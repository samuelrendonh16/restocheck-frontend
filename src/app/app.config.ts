/**
 * APP CONFIG
 * 
 * Configuración principal de la aplicación Angular.
 * Aquí se registran los providers globales.
 */

import { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';

export const appConfig: ApplicationConfig = {
    providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([authInterceptor]))  // HttpClient + token JWT en cada petición
    ]
};