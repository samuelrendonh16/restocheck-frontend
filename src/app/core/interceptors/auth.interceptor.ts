/**
 * AUTH INTERCEPTOR
 *
 * - Agrega "Authorization: Bearer <token>" a todas las peticiones al backend
 *   (excepto el login, que es público).
 * - Si el backend responde 401 (token inválido, expirado o ausente),
 *   cierra la sesión y manda al login.
 */

import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

const RUTA_LOGIN = '/auth/login-real';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
    const authService = inject(AuthService);
    const esLogin = req.url.endsWith(RUTA_LOGIN);
    const token = authService.getToken();

    const request = token && !esLogin
        ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
        : req;

    return next(request).pipe(
        catchError((error: HttpErrorResponse) => {
            if (error.status === 401 && !esLogin) {
                console.warn('🔒 Sesión inválida o expirada:', error.error?.error?.message);
                authService.logout();
            }
            return throwError(() => error);
        })
    );
};
