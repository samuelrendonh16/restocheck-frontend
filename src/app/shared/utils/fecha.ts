/**
 * FECHAS EN HORA DE COLOMBIA
 *
 * toISOString() da la fecha en UTC (5 horas adelante de Colombia): desde
 * las 7 pm "hoy" pasaba a ser mañana. Todo "hoy" del front sale de aquí.
 */

const ZONA_HORARIA = 'America/Bogota';

/** Fecha YYYY-MM-DD en Colombia (hoy, o desplazada `dias` días) */
export function hoyColombia(dias: number = 0): string {
    const fecha = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
    // en-CA formatea como YYYY-MM-DD
    return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_HORARIA }).format(fecha);
}

/** Misma fecha del mes anterior (en Colombia), YYYY-MM-DD */
export function haceUnMesColombia(): string {
    const [a, m, d] = hoyColombia().split('-').map(Number);
    return new Date(Date.UTC(a, m - 2, d)).toISOString().split('T')[0];
}
