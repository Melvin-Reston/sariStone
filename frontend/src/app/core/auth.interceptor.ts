// Adds the right sign-in token to every API request, and signs out when the session has ended.
// Admin, store and helper tokens are kept apart: a store token never goes to an admin or
// helper route, a helper token never goes to a store route, and an admin token never goes
// to a store or helper route.
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { HelperAuthService } from './helper-auth.service';
import { StoreAuthService } from './store-auth.service';

const SESSION_ENDED_CODES = ['SESSION_EXPIRED', 'NOT_SIGNED_IN'];

// Store routes live under /api/store/ and /api/store-auth/;
// helper routes live under /api/helper/ and /api/helper-auth/.
function isStoreRequest(url: string): boolean {
  return url.startsWith(`${environment.apiUrl}/store/`) || url.startsWith(`${environment.apiUrl}/store-auth/`);
}

function isHelperRequest(url: string): boolean {
  return url.startsWith(`${environment.apiUrl}/helper/`) || url.startsWith(`${environment.apiUrl}/helper-auth/`);
}

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const adminAuth = inject(AuthService);
  const storeAuth = inject(StoreAuthService);
  const helperAuth = inject(HelperAuthService);
  const isApiRequest = request.url.startsWith(environment.apiUrl);
  const storeRequest = isStoreRequest(request.url);
  const helperRequest = isHelperRequest(request.url);
  const token = helperRequest ? helperAuth.token : storeRequest ? storeAuth.token : adminAuth.token;

  if (isApiRequest && token) {
    request = request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  return next(request).pipe(
    catchError((error: HttpErrorResponse) => {
      if (isApiRequest && error.status === 401 && SESSION_ENDED_CODES.includes(error.error?.code)) {
        if (helperRequest) {
          helperAuth.endSession();
        } else if (storeRequest) {
          storeAuth.endSession();
        } else {
          adminAuth.endSession();
        }
      }
      return throwError(() => error);
    }),
  );
};
