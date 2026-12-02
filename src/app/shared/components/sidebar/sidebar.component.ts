/**
 * SIDEBAR COMPONENT
 * 
 * Barra lateral de navegación que incluye:
 * - Logo y nombre de empresa
 * - Selector de sede activa
 * - Menú de navegación
 * - Info del usuario y logout
 */

import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { TabletsService } from '../../../core/services/tablets.service';
import { UserSession, Sede, SedeActiva } from '../../models';

interface MenuItem {
    label: string;
    icon: string;
    route: string;
    permiso: string;
    soloSedesConTablets?: boolean;   // se muestra solo si la sede tiene el módulo encendido
}

@Component({
    selector: 'app-sidebar',
    standalone: true,
    imports: [CommonModule, RouterModule],
    templateUrl: './sidebar.component.html',
    styleUrls: ['./sidebar.component.css']
})
export class SidebarComponent implements OnInit {

    session: UserSession | null = null;
    sedeActiva: SedeActiva | null = null;
    sedes: Sede[] = [];
    
    // Controla si el dropdown de sedes está abierto
    sedeDropdownOpen: boolean = false;

    // ¿La sede activa tiene encendido el control de tablets?
    tabletsHabilitado = false;
    private sedeConsultada = 0;

    // Menú de navegación
    menuItems: MenuItem[] = [
        { 
            label: 'Panel', 
            icon: '🏠', 
            route: '/panel',
            permiso: 'VER_PANEL'
        },
        { 
            label: 'Tareas', 
            icon: '✅', 
            route: '/tareas',
            permiso: 'VER_TAREAS'
        },
        {
            label: 'Tablets',
            icon: '📱',
            route: '/tablets',
            permiso: 'VER_TAREAS',
            soloSedesConTablets: true
        },
        {
            label: 'Reportes',
            icon: '📊', 
            route: '/reportes',
            permiso: 'VER_REPORTES'
        },
        { 
            label: 'Configuración', 
            icon: '⚙️', 
            route: '/configuracion',
            permiso: 'GESTIONAR_CONFIG'
        }
    ];

    constructor(
        private authService: AuthService,
        private tabletsService: TabletsService,
        private cdr: ChangeDetectorRef
    ) { }

    ngOnInit(): void {
        // Suscribirse a cambios en la sesión
        this.authService.session$.subscribe(session => {
            this.session = session;
            if (session) {
                this.sedes = session.sedes;
                this.sedeActiva = session.sedeActiva;
                const sedeId = session.sedeActiva?.id || 0;
                if (sedeId !== this.sedeConsultada) {
                    this.sedeConsultada = sedeId;
                    this.consultarTablets();
                }
            }
        });

        // Si un admin enciende/apaga el módulo, actualizar el menú sin recargar
        this.tabletsService.moduloCambio$.subscribe(() => this.consultarTablets());
    }

    private consultarTablets(): void {
        if (!this.sedeConsultada) { this.tabletsHabilitado = false; return; }
        const sedeId = this.sedeConsultada;
        this.tabletsService.moduloHabilitado(sedeId).subscribe({
            next: h => {
                if (sedeId === this.sedeConsultada) { this.tabletsHabilitado = h; this.cdr.markForCheck(); }
            },
            error: () => { this.tabletsHabilitado = false; this.cdr.markForCheck(); }
        });
    }

    /**
     * Verificar si el usuario tiene permiso para ver un item del menú
     */
    hasPermission(codigoPermiso: string): boolean {
        return this.authService.hasPermission(codigoPermiso);
    }

    /**
     * Un item se ve si el rol tiene el permiso y, en Tablets, si la sede tiene
     * el módulo encendido (quien gestiona sedes lo ve siempre, para poder encenderlo).
     */
    puedeVer(item: MenuItem): boolean {
        if (!this.hasPermission(item.permiso)) return false;
        if (item.soloSedesConTablets) {
            return this.tabletsHabilitado || this.hasPermission('GESTIONAR_SEDES');
        }
        return true;
    }

    /**
     * Toggle del dropdown de sedes
     */
    toggleSedeDropdown(): void {
        this.sedeDropdownOpen = !this.sedeDropdownOpen;
    }

    /**
     * Cambiar sede activa
     */
    cambiarSede(sede: Sede): void {
        const sedeActiva: SedeActiva = {
            id: sede.id,
            nombre: sede.nombre,
            codigo: sede.codigo
        };
        this.authService.cambiarSede(sedeActiva);
        this.sedeActiva = sedeActiva;
        this.sedeDropdownOpen = false;
    }

    /**
     * Cerrar sesión
     */
    logout(): void {
        this.authService.logout();
    }
}