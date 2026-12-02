/**
 * CONTROL DE TABLETS
 *
 * Entrega y devolución de tablets a meseros con foto, estado y firma.
 * La cadena de custodia muestra en manos de quién se dañó cada tablet.
 *
 * - El mesero NO es usuario del sistema: su nombre se escribe en la entrega.
 * - Quien registra es el usuario con sesión abierta (admin de sede, etc.).
 * - El módulo se enciende por sede (pestaña "Sedes", requiere GESTIONAR_SEDES).
 */

import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { TabletsService } from '../../core/services/tablets.service';
import { UserSession } from '../../shared/models';
import {
    CHECKLIST_TABLET, Checklist, ClaveChecklist, EstadoTablet, FotoRef,
    MovimientoTablet, SedeModulo, Tablet, TURNOS_TABLET
} from '../../shared/models/tablet.model';

type Vista = 'tablets' | 'bitacora' | 'novedades' | 'sedes';

interface ModalMovimiento {
    tipo: 'ENTREGA' | 'DEVOLUCION';
    tablet: Tablet;
    entrega: MovimientoTablet | null;   // en devolución: cómo la recibió
    paso: number;
    responsable: string;
    turno: string;
    fotoFrente: string | null;
    fotoRespaldo: string | null;
    check: Record<ClaveChecklist, boolean | null>;
    bateria: number;
    nota: string;
    firmado: boolean;
    procesandoFoto: boolean;
    guardando: boolean;
    error: string;
}

const ESTADOS: Record<EstadoTablet, string> = {
    DISPONIBLE: 'Disponible', EN_USO: 'En uso', NOVEDAD: 'Con novedad', REPARACION: 'En reparación'
};

/** Reduce la foto en el navegador antes de subirla (~100-200 KB) */
async function comprimirImagen(archivo: File, ladoMax = 1280, calidad = 0.72): Promise<string> {
    const url = URL.createObjectURL(archivo);
    try {
        const img = await new Promise<HTMLImageElement>((ok, mal) => {
            const i = new Image();
            i.onload = () => ok(i);
            i.onerror = () => mal(new Error('No se pudo leer la foto'));
            i.src = url;
        });
        const escala = Math.min(1, ladoMax / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * escala);
        canvas.height = Math.round(img.naturalHeight * escala);
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', calidad);
    } finally {
        URL.revokeObjectURL(url);
    }
}

function hoyLocal(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

@Component({
    selector: 'app-tablets',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './tablets.component.html',
    styleUrls: ['./tablets.component.css']
})
export class TabletsComponent implements OnInit, OnDestroy {

    readonly CHECKLIST = CHECKLIST_TABLET;
    readonly TURNOS = TURNOS_TABLET;

    session: UserSession | null = null;
    sedeId = 0;
    sedeNombre = '';
    habilitado: boolean | null = null;   // null = consultando
    puedeConfigurar = false;

    vista: Vista = 'tablets';
    tablets: Tablet[] = [];
    cargando = false;
    error = '';
    sel: Tablet | null = null;
    movs: MovimientoTablet[] = [];
    cargandoMovs = false;

    // Acción de estado en la ficha (reparación / disponible)
    accionEstado: 'REPARACION' | 'DISPONIBLE' | null = null;
    notaEstado = '';

    // Nueva tablet
    formNueva = { abierto: false, codigo: '', modelo: '', serial: '', guardando: false, error: '' };

    // Bitácora / novedades / sedes
    bitacoraFecha = hoyLocal();
    bitacoraItems: MovimientoTablet[] = [];
    novedadesItems: MovimientoTablet[] = [];
    ranking: { nombre: string; total: number }[] = [];
    sedesModulo: SedeModulo[] = [];
    cargandoVista = false;

    responsablesSugeridos: string[] = [];
    modal: ModalMovimiento | null = null;
    toastMsg = '';
    zoomUrl: string | null = null;

    private subs: Subscription[] = [];
    private toastTimer: ReturnType<typeof setTimeout> | undefined;
    private limpiarFirmaFn: (() => void) | null = null;

    /** Ajusta el lienzo de la firma si cambia de tamaño (p. ej. al girar el celular) */
    private firmaObserver: ResizeObserver | null = null;

    @ViewChild('detalle') private detalleRef?: ElementRef<HTMLElement>;

    @ViewChild('firmaCanvas') set firmaCanvas(ref: ElementRef<HTMLCanvasElement> | undefined) {
        this.firmaObserver?.disconnect();
        this.firmaObserver = null;
        if (!ref) return;
        const c = ref.nativeElement;
        setTimeout(() => {
            this.prepararFirma(c);
            let ancho = Math.round(c.getBoundingClientRect().width);
            this.firmaObserver = new ResizeObserver(() => {
                const nuevo = Math.round(c.getBoundingClientRect().width);
                if (nuevo && Math.abs(nuevo - ancho) > 2) {
                    // El lienzo cambió de ancho: se rehace y se pide firmar de nuevo
                    ancho = nuevo;
                    this.prepararFirma(c);
                    this.firmaDataUrl = '';
                    if (this.modal?.firmado) { this.modal.firmado = false; this.refrescar(); }
                }
            });
            this.firmaObserver.observe(c);
        });
    }

    constructor(
        private authService: AuthService,
        private tabletsService: TabletsService,
        private cdr: ChangeDetectorRef
    ) { }

    ngOnInit(): void {
        this.subs.push(this.authService.session$.subscribe(session => {
            if (!session) return;
            this.session = session;
            this.puedeConfigurar = this.authService.hasPermission('GESTIONAR_SEDES');
            const nuevaSedeId = session.sedeActiva?.id || 1;
            if (nuevaSedeId !== this.sedeId) {
                this.sedeId = nuevaSedeId;
                this.sedeNombre = session.sedeActiva?.nombre || '';
                this.cargarTodo();
            }
        }));
    }

    ngOnDestroy(): void {
        this.subs.forEach(s => s.unsubscribe());
        clearTimeout(this.toastTimer);
        this.firmaObserver?.disconnect();
    }

    private refrescar(): void { this.cdr.markForCheck(); }

    // =================================================================
    // Carga
    // =================================================================

    cargarTodo(): void {
        this.habilitado = null;
        this.sel = null;
        this.movs = [];
        this.tablets = [];
        this.tabletsService.moduloHabilitado(this.sedeId).subscribe({
            next: h => {
                this.habilitado = h;
                if (h) {
                    this.vista = this.vista === 'sedes' && !this.puedeConfigurar ? 'tablets' : this.vista;
                    this.cargarTablets();
                    this.cargarVista();
                    this.tabletsService.responsables(this.sedeId).subscribe(r => { this.responsablesSugeridos = r; this.refrescar(); });
                } else if (this.puedeConfigurar) {
                    this.vista = 'sedes';
                    this.cargarVista();
                }
                this.refrescar();
            },
            error: e => { this.habilitado = false; this.error = e.message; this.refrescar(); }
        });
    }

    cargarTablets(seleccionarId?: number): void {
        this.cargando = true;
        this.error = '';
        this.tabletsService.listar(this.sedeId).subscribe({
            next: lista => {
                this.tablets = lista;
                this.cargando = false;
                const id = seleccionarId ?? this.sel?.id ?? lista[0]?.id;
                const t = lista.find(x => x.id === id) || lista[0] || null;
                if (t) this.seleccionar(t); else { this.sel = null; this.movs = []; }
                this.refrescar();
            },
            error: e => { this.cargando = false; this.error = e.message; this.refrescar(); }
        });
    }

    seleccionar(t: Tablet, desdeLista = false): void {
        const misma = this.sel?.id === t.id;
        this.sel = t;
        this.accionEstado = null;
        if (!misma) this.movs = [];
        // En celular la ficha queda debajo de la lista: llevar al usuario a ella
        if (desdeLista && window.matchMedia('(max-width: 768px)').matches) {
            this.refrescar();
            setTimeout(() => this.detalleRef?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }
        this.cargandoMovs = true;
        this.tabletsService.movimientos(t.id).subscribe({
            next: m => { if (this.sel?.id === t.id) { this.movs = m; this.cargandoMovs = false; this.refrescar(); } },
            error: e => { this.cargandoMovs = false; this.mostrarToast(e.message); this.refrescar(); }
        });
    }

    /** Celular: volver arriba, a la lista */
    verLista(): void {
        document.querySelector('.tablets-page')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    cambiarVista(v: Vista): void {
        this.vista = v;
        this.cargarVista();
    }

    cargarVista(): void {
        if (this.vista === 'tablets') return;
        this.cargandoVista = true;
        const fin = () => { this.cargandoVista = false; this.refrescar(); };
        const err = (e: Error) => { this.mostrarToast(e.message); fin(); };
        if (this.vista === 'bitacora') {
            this.tabletsService.bitacora(this.sedeId, this.bitacoraFecha).subscribe({ next: r => { this.bitacoraItems = r; fin(); }, error: err });
        } else if (this.vista === 'novedades') {
            this.tabletsService.novedades(this.sedeId, 30).subscribe({
                next: r => { this.novedadesItems = r; this.ranking = this.calcularRanking(r); fin(); }, error: err
            });
        } else if (this.vista === 'sedes' && this.session) {
            this.tabletsService.sedesModulo(this.session.empresa.id).subscribe({ next: r => { this.sedesModulo = r; fin(); }, error: err });
        }
    }

    private calcularRanking(items: MovimientoTablet[]): { nombre: string; total: number }[] {
        const por = new Map<string, { nombre: string; total: number }>();
        for (const m of items) {
            if (!m.responsableNovedad) continue;
            const clave = m.responsableNovedad.trim().toLowerCase();
            const r = por.get(clave) || { nombre: m.responsableNovedad.trim(), total: 0 };
            r.total++;
            por.set(clave, r);
        }
        return [...por.values()].sort((a, b) => b.total - a.total);
    }

    get maxRanking(): number { return Math.max(1, ...this.ranking.map(r => r.total)); }
    get pendientesRevision(): MovimientoTablet[] { return this.novedadesItems.filter(m => m.requiereRevision); }

    // =================================================================
    // Ayudas de presentación
    // =================================================================

    estadoTexto(e: EstadoTablet): string { return ESTADOS[e]; }
    claseEstado(e: EstadoTablet): string { return e.toLowerCase().replace('_', '-'); }
    fotoUrl(id: number): string { return this.tabletsService.fotoUrl(id); }
    fotosVisibles(f: FotoRef[] | null): FotoRef[] { return (f || []).filter(x => x.tipo !== 'FIRMA'); }
    firmaDe(f: FotoRef[] | null): FotoRef | undefined { return (f || []).find(x => x.tipo === 'FIRMA'); }

    fallasDe(ck: Partial<Checklist> | null): string[] {
        if (!ck) return [];
        return CHECKLIST_TABLET.filter(([k]) => ck[k] === false).map(([, , falla]) => falla);
    }

    conteo(estado: EstadoTablet): number { return this.tablets.filter(t => t.estado === estado).length; }
    readonly ordenEstados: EstadoTablet[] = ['DISPONIBLE', 'EN_USO', 'NOVEDAD', 'REPARACION'];

    resumenTablet(t: Tablet): string {
        if (t.estado === 'EN_USO') return `Con ${t.responsable}`;
        if (t.estado === 'NOVEDAD') {
            const f = this.fallasDe(t.checklistNovedad);
            return f.length ? f.join(', ') : 'Con novedad';
        }
        if (t.estado === 'REPARACION') return 'En servicio técnico';
        return 'Lista para entregar';
    }

    tituloMov(m: MovimientoTablet): string {
        switch (m.tipo) {
            case 'ENTREGA': return `Entregada a ${m.responsable}`;
            case 'DEVOLUCION': return `Devuelta por ${m.responsable}`;
            case 'REPARACION': return 'Enviada a reparación';
            default: return 'Marcada como disponible';
        }
    }

    claseMov(m: MovimientoTablet): string {
        if (m.tipo === 'REPARACION' || m.tipo === 'DISPONIBLE') return 'taller';
        if (m.responsableNovedad) return 'falla';
        if (m.requiereRevision) return 'revisar';
        return m.tipo === 'ENTREGA' ? 'entrega' : 'devolucion';
    }

    iconoMov(m: MovimientoTablet): string {
        return { ENTREGA: '↗', DEVOLUCION: '↙', REPARACION: '⚒', DISPONIBLE: '✓' }[m.tipo];
    }

    zoom(id: number): void { this.zoomUrl = this.fotoUrl(id); }

    /** "2 dic, 4:10 p. m." en hora local */
    fechaCorta(f: string | null | undefined): string {
        return f ? new Date(f).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
    }
    hora(f: string | null | undefined): string {
        return f ? new Date(f).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) : '';
    }

    mostrarToast(msg: string): void {
        this.toastMsg = msg;
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => { this.toastMsg = ''; this.refrescar(); }, 4000);
        this.refrescar();
    }

    // =================================================================
    // Inventario y estado
    // =================================================================

    crearTablet(): void {
        const f = this.formNueva;
        if (!f.codigo.trim() || !this.session) { f.error = 'Escribe el código de la tablet (ej. TAB-01)'; return; }
        f.guardando = true; f.error = '';
        this.tabletsService.crear({
            empresaId: this.session.empresa.id, sedeId: this.sedeId,
            codigo: f.codigo.trim(), modelo: f.modelo.trim(), serial: f.serial.trim(),
            usuarioId: this.session.usuario.id
        }).subscribe({
            next: (r: any) => {
                this.formNueva = { abierto: false, codigo: '', modelo: '', serial: '', guardando: false, error: '' };
                this.mostrarToast(`Tablet ${r.data.codigo} agregada`);
                this.cargarTablets(r.data.id);
            },
            error: e => { f.guardando = false; f.error = e.message; this.refrescar(); }
        });
    }

    darDeBaja(t: Tablet): void {
        if (!confirm(`¿Dar de baja la ${t.codigo}? Deja de aparecer en la lista; su historial se conserva.`)) return;
        this.tabletsService.darDeBaja(t.id).subscribe({
            next: () => { this.mostrarToast(`${t.codigo} dada de baja`); this.sel = null; this.cargarTablets(); },
            error: e => this.mostrarToast(e.message)
        });
    }

    confirmarEstado(): void {
        if (!this.sel || !this.accionEstado || !this.session) return;
        const t = this.sel, estado = this.accionEstado;
        this.tabletsService.cambiarEstado(t.id, estado, this.notaEstado, this.session.usuario.id).subscribe({
            next: () => {
                this.accionEstado = null; this.notaEstado = '';
                this.mostrarToast(estado === 'REPARACION' ? `${t.codigo} enviada a reparación` : `${t.codigo} disponible`);
                this.cargarTablets(t.id);
            },
            error: e => this.mostrarToast(e.message)
        });
    }

    toggleModulo(s: SedeModulo): void {
        if (!this.session) return;
        const nuevo = !s.habilitado;
        this.tabletsService.setModulo(s.sedeId, nuevo, this.session.usuario.id, this.session.rol.id).subscribe({
            next: () => {
                s.habilitado = nuevo;
                this.mostrarToast(`Control de tablets ${nuevo ? 'habilitado' : 'deshabilitado'} en ${s.nombre}`);
                this.tabletsService.moduloCambio$.next();
                if (s.sedeId === this.sedeId) {
                    this.habilitado = nuevo;
                    if (nuevo) { this.cargarTablets(); this.tabletsService.responsables(this.sedeId).subscribe(r => this.responsablesSugeridos = r); }
                }
                this.refrescar();
            },
            error: e => this.mostrarToast(e.message)
        });
    }

    cambiarFechaBitacora(): void { this.cargarVista(); }

    // =================================================================
    // Entrega / devolución (asistente por pasos)
    // =================================================================

    abrirMovimiento(tipo: 'ENTREGA' | 'DEVOLUCION'): void {
        if (!this.sel) return;
        const entrega = tipo === 'DEVOLUCION'
            ? this.movs.find(m => m.tipo === 'ENTREGA' && m.id === this.sel!.entregaId) || null
            : null;
        this.modal = {
            tipo, tablet: this.sel, entrega, paso: 0,
            responsable: tipo === 'DEVOLUCION' ? (this.sel.responsable || '') : '',
            turno: '', fotoFrente: null, fotoRespaldo: null,
            check: { pantalla: null, carcasa: null, tactil: null, cargador: null, funda: null },
            bateria: tipo === 'ENTREGA' ? 100 : 50, nota: '', firmado: false,
            procesandoFoto: false, guardando: false, error: ''
        };
    }

    get pasos(): string[] {
        return this.modal?.tipo === 'ENTREGA' ? ['Quién recibe', 'Fotos y estado', 'Firma'] : ['Fotos y estado', 'Firma'];
    }
    get pasoActual(): string { return this.modal ? this.pasos[this.modal.paso] : ''; }
    get esUltimoPaso(): boolean { return !!this.modal && this.modal.paso === this.pasos.length - 1; }
    get fallasModal(): string[] { return this.modal ? this.fallasDe(this.modal.check as Partial<Checklist>) : []; }
    get primerNombre(): string { return (this.modal?.responsable || '').trim().split(' ')[0] || 'el mesero'; }

    /** Qué falta para avanzar (vacío = se puede) */
    get falta(): string {
        const m = this.modal;
        if (!m) return '';
        if (this.pasoActual === 'Quién recibe') {
            if (m.responsable.trim().length < 3) return 'Escribe el nombre del mesero';
            if (!m.turno) return 'Elige el turno';
        }
        if (this.pasoActual === 'Fotos y estado') {
            if (m.procesandoFoto) return 'Procesando foto...';
            if (!m.fotoFrente || !m.fotoRespaldo) return 'Faltan las dos fotos';
            if (Object.values(m.check).some(v => v === null)) return 'Responde todo el estado';
            if (this.fallasModal.length && m.nota.trim().length < 5) return 'Describe la novedad';
        }
        if (this.pasoActual === 'Firma' && !m.firmado) return 'Falta la firma';
        return '';
    }

    /** Aviso de a quién se le carga una novedad, mientras se llena el estado */
    get avisoNovedad(): { clase: string; titulo: string; texto: string } | null {
        const m = this.modal;
        if (!m || !this.fallasModal.length) return null;
        if (m.tipo === 'DEVOLUCION') {
            const nuevas = CHECKLIST_TABLET.filter(([k]) => m.check[k] === false && m.entrega?.checklist?.[k] !== false);
            if (!nuevas.length) {
                return { clase: 'amar', titulo: 'Ya venía así.', texto: 'Estas novedades se anotaron al entregarla; no se cargan a nadie nuevo.' };
            }
            const hora = m.entrega ? new Date(m.entrega.fecha).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) : '';
            return { clase: 'rojo', titulo: `Esta novedad queda a nombre de ${m.responsable}.`, texto: `La recibió${hora ? ' a las ' + hora : ''} sin ese daño, con foto y firma.` };
        }
        const ultDev = this.movs.find(x => x.tipo === 'DEVOLUCION');
        if (ultDev && !this.fallasDe(ultDev.checklist).length) {
            const cuando = new Date(ultDev.fecha).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
            return { clase: 'amar', titulo: 'Este daño no se anotó en la última devolución', texto: `(${ultDev.responsable}, ${cuando}). Queda marcado para revisar con las fotos de esa devolución. ${this.primerNombre} no queda como responsable.` };
        }
        return { clase: 'amar', titulo: 'Novedad anotada antes de entregar.', texto: `Así no se le carga a ${this.primerNombre}.` };
    }

    marcar(k: ClaveChecklist, v: boolean): void { if (this.modal) this.modal.check[k] = v; }
    marcarTodo(): void { if (this.modal) CHECKLIST_TABLET.forEach(([k]) => this.modal!.check[k] = true); }

    async onFoto(ev: Event, slot: 'fotoFrente' | 'fotoRespaldo'): Promise<void> {
        const input = ev.target as HTMLInputElement;
        const archivo = input.files?.[0];
        input.value = '';
        if (!archivo || !this.modal) return;
        const m = this.modal;
        m.procesandoFoto = true; m.error = '';
        this.refrescar();
        try {
            m[slot] = await comprimirImagen(archivo);
        } catch (e: any) {
            m.error = e.message || 'No se pudo procesar la foto';
        } finally {
            m.procesandoFoto = false;
            this.refrescar();
        }
    }

    siguiente(): void { if (this.modal && !this.falta) { this.modal.paso++; this.modal.error = ''; } }
    atras(): void { if (this.modal) { this.modal.paso--; this.modal.firmado = false; this.firmaDataUrl = ''; this.modal.error = ''; } }
    cerrarModal(): void { if (!this.modal?.guardando) { this.modal = null; this.limpiarFirmaFn = null; } }
    limpiarFirma(): void { this.limpiarFirmaFn?.(); }

    private firmaDataUrl = '';

    private prepararFirma(c: HTMLCanvasElement): void {
        const r = c.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        c.width = Math.round(r.width * dpr);
        c.height = Math.round(r.height * dpr);
        const x = c.getContext('2d')!;
        x.scale(dpr, dpr);
        x.lineWidth = 2.4; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#1a1a2e';
        let dibujando = false, trazo = 0;
        const pos = (e: PointerEvent): [number, number] => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
        c.onpointerdown = e => { dibujando = true; c.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...pos(e)); };
        c.onpointermove = e => { if (!dibujando) return; x.lineTo(...pos(e)); x.stroke(); trazo++; };
        c.onpointerup = () => {
            dibujando = false;
            if (trazo > 15 && this.modal) {
                this.firmaDataUrl = c.toDataURL('image/png');
                if (!this.modal.firmado) { this.modal.firmado = true; this.refrescar(); }
            }
        };
        this.limpiarFirmaFn = () => {
            x.clearRect(0, 0, c.width, c.height); trazo = 0; this.firmaDataUrl = '';
            if (this.modal) this.modal.firmado = false;
            this.refrescar();
        };
    }

    confirmar(): void {
        const m = this.modal;
        if (!m || this.falta || !this.session || !this.firmaDataUrl) return;
        m.guardando = true; m.error = '';
        const datos = {
            usuarioId: this.session.usuario.id,
            responsable: m.responsable.trim(),
            turno: m.turno || undefined,
            checklist: m.check as Checklist,
            bateria: m.bateria,
            nota: m.nota.trim(),
            fotoFrente: m.fotoFrente!,
            fotoRespaldo: m.fotoRespaldo!,
            firma: this.firmaDataUrl
        };
        const t = m.tablet;
        const peticion: Observable<{ id: number; responsableNovedad?: string | null }> = m.tipo === 'ENTREGA'
            ? this.tabletsService.entregar(t.id, datos)
            : this.tabletsService.recibir(t.id, datos);
        peticion.subscribe({
            next: r => {
                const msg = m.tipo === 'ENTREGA'
                    ? `${t.codigo} entregada a ${datos.responsable}`
                    : r.responsableNovedad
                        ? `${t.codigo} recibida con novedad, a nombre de ${r.responsableNovedad}`
                        : `${t.codigo} recibida sin novedad`;
                this.modal = null;
                this.limpiarFirmaFn = null;
                this.firmaDataUrl = '';
                this.mostrarToast(msg);
                this.cargarTablets(t.id);
                if (m.tipo === 'ENTREGA') this.tabletsService.responsables(this.sedeId).subscribe(x => { this.responsablesSugeridos = x; this.refrescar(); });
            },
            error: (e: Error) => { m.guardando = false; m.error = e.message; this.refrescar(); }
        });
    }
}
