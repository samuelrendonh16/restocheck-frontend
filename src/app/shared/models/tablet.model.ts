/**
 * MODELOS: Control de tablets
 */

export type EstadoTablet = 'DISPONIBLE' | 'EN_USO' | 'NOVEDAD' | 'REPARACION';
export type TipoMovimiento = 'ENTREGA' | 'DEVOLUCION' | 'REPARACION' | 'DISPONIBLE';
export type ClaveChecklist = 'pantalla' | 'carcasa' | 'tactil' | 'cargador' | 'funda';
export type Checklist = Record<ClaveChecklist, boolean>;

export interface FotoRef {
    id: number;
    tipo: 'FRENTE' | 'RESPALDO' | 'FIRMA';
}

export interface Tablet {
    id: number;
    codigo: string;
    modelo: string | null;
    serial: string | null;
    estado: EstadoTablet;
    entregaId: number | null;
    responsable: string | null;
    turno: string | null;
    entregadaEn: string | null;
    ultimaFotoMovimiento: TipoMovimiento | null;
    ultimaFotoFecha: string | null;
    ultimasFotos: FotoRef[] | null;
    responsableNovedad: string | null;
    checklistNovedad: Partial<Checklist> | null;
}

export interface MovimientoTablet {
    id: number;
    tabletId: number;
    tabletCodigo: string;
    tipo: TipoMovimiento;
    responsable: string | null;
    turno: string | null;
    checklist: Partial<Checklist> | null;
    bateria: number | null;
    nota: string | null;
    responsableNovedad: string | null;
    requiereRevision: boolean;
    entregaId: number | null;
    entregaFecha: string | null;
    fecha: string;
    registradoPor: string;
    fotos: FotoRef[];
    fotosEntrega: FotoRef[];
}

export interface SedeModulo {
    sedeId: number;
    nombre: string;
    codigo: string;
    habilitado: boolean;
    tablets: number;
}

/** Puntos del estado: [clave, cómo se pregunta, cómo se nombra la falla] */
export const CHECKLIST_TABLET: [ClaveChecklist, string, string][] = [
    ['pantalla', 'Pantalla sin grietas ni rayones', 'Pantalla rota o rayada'],
    ['carcasa',  'Carcasa y esquinas sin golpes',   'Golpe en carcasa o esquinas'],
    ['tactil',   'Enciende y responde al tacto',    'No enciende o no responde al tacto'],
    ['cargador', 'Cargador y cable completos',      'Falta cargador o cable'],
    ['funda',    'Funda protectora puesta',         'Sin funda o funda rota'],
];

export const TURNOS_TABLET = ['Mañana', 'Almuerzo', 'Noche', 'Doble'];
