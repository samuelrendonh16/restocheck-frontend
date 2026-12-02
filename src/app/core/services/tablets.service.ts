/**
 * TABLETS SERVICE
 *
 * Llamadas del módulo Control de tablets y aviso de cambios del módulo por sede
 * (para que el menú lateral muestre u oculte "Tablets" sin recargar).
 */

import { Injectable } from '@angular/core';
import { Observable, Subject, map } from 'rxjs';
import { ApiService } from './api.service';
import { environment } from '../../../environments/environment';
import { Checklist, MovimientoTablet, SedeModulo, Tablet } from '../../shared/models/tablet.model';

interface Resp<T> { success: boolean; data: T; }

export interface DatosMovimiento {
    usuarioId: number;
    responsable?: string;
    turno?: string;
    checklist: Checklist;
    bateria: number;
    nota: string;
    fotoFrente: string;
    fotoRespaldo: string;
    firma: string;
}

@Injectable({ providedIn: 'root' })
export class TabletsService {

    /** Emite cuando se enciende/apaga el módulo en alguna sede */
    readonly moduloCambio$ = new Subject<void>();

    constructor(private api: ApiService) { }

    fotoUrl(id: number): string {
        return `${environment.apiUrl}/tablets/fotos/${id}`;
    }

    moduloHabilitado(sedeId: number): Observable<boolean> {
        return this.api.get<Resp<{ habilitado: boolean }>>(`/tablets/modulo/${sedeId}`).pipe(map(r => r.data.habilitado));
    }

    sedesModulo(empresaId: number): Observable<SedeModulo[]> {
        return this.api.get<Resp<SedeModulo[]>>(`/tablets/modulo/sedes/${empresaId}`).pipe(map(r => r.data));
    }

    setModulo(sedeId: number, habilitado: boolean, usuarioId: number, rolId: number): Observable<unknown> {
        return this.api.put(`/tablets/modulo/${sedeId}`, { habilitado, usuarioId, rolId });
    }

    listar(sedeId: number): Observable<Tablet[]> {
        return this.api.get<Resp<Tablet[]>>(`/tablets/sede/${sedeId}`).pipe(map(r => r.data));
    }

    crear(datos: { empresaId: number; sedeId: number; codigo: string; modelo: string; serial: string; usuarioId: number }): Observable<unknown> {
        return this.api.post('/tablets', datos);
    }

    darDeBaja(tabletId: number): Observable<unknown> {
        return this.api.delete(`/tablets/${tabletId}`);
    }

    movimientos(tabletId: number): Observable<MovimientoTablet[]> {
        return this.api.get<Resp<MovimientoTablet[]>>(`/tablets/${tabletId}/movimientos`).pipe(map(r => r.data));
    }

    entregar(tabletId: number, datos: DatosMovimiento): Observable<{ id: number; requiereRevision: boolean }> {
        return this.api.post<Resp<{ id: number; requiereRevision: boolean }>>(`/tablets/${tabletId}/entrega`, datos).pipe(map(r => r.data));
    }

    recibir(tabletId: number, datos: DatosMovimiento): Observable<{ id: number; estado: string; responsableNovedad: string | null }> {
        return this.api.post<Resp<{ id: number; estado: string; responsableNovedad: string | null }>>(`/tablets/${tabletId}/devolucion`, datos).pipe(map(r => r.data));
    }

    cambiarEstado(tabletId: number, estado: 'REPARACION' | 'DISPONIBLE', nota: string, usuarioId: number): Observable<unknown> {
        return this.api.post(`/tablets/${tabletId}/estado`, { estado, nota, usuarioId });
    }

    bitacora(sedeId: number, fecha: string): Observable<MovimientoTablet[]> {
        return this.api.get<Resp<MovimientoTablet[]>>(`/tablets/bitacora/${sedeId}?fecha=${fecha}`).pipe(map(r => r.data));
    }

    novedades(sedeId: number, dias = 30): Observable<MovimientoTablet[]> {
        return this.api.get<Resp<MovimientoTablet[]>>(`/tablets/novedades/${sedeId}?dias=${dias}`).pipe(map(r => r.data));
    }

    responsables(sedeId: number): Observable<string[]> {
        return this.api.get<Resp<string[]>>(`/tablets/responsables/${sedeId}`).pipe(map(r => r.data));
    }
}
