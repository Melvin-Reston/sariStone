import { Routes } from '@angular/router';
import { authGuard, guestGuard, helperGuard, helperGuestGuard, storeGuard, storeGuestGuard, superUserGuard } from './core/guards';
import { AdminLayoutComponent } from './layout/admin-layout.component';
import { HelperLayoutComponent } from './layout/helper-layout.component';
import { StoreLayoutComponent } from './layout/store-layout.component';

export const routes: Routes = [
  // Admin sign-in pages
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Sign in · SariStone Admin',
    loadComponent: () => import('./pages/admin/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'forgot-password',
    canActivate: [guestGuard],
    title: 'Forgot password · SariStone Admin',
    loadComponent: () => import('./pages/admin/forgot-password/forgot-password.component').then((m) => m.ForgotPasswordComponent),
  },
  {
    path: 'reset-password',
    canActivate: [guestGuard],
    title: 'Reset password · SariStone Admin',
    loadComponent: () => import('./pages/admin/reset-password/reset-password.component').then((m) => m.ResetPasswordComponent),
  },
  // Store sign-in pages
  {
    path: 'store/login',
    canActivate: [storeGuestGuard],
    title: 'Sign in · SariStone',
    loadComponent: () => import('./pages/store/login/store-login.component').then((m) => m.StoreLoginComponent),
  },
  {
    path: 'store/create-account',
    canActivate: [storeGuestGuard],
    title: 'Create account · SariStone',
    loadComponent: () => import('./pages/store/create-account/create-account.component').then((m) => m.CreateAccountComponent),
  },
  {
    path: 'store/forgot-password',
    canActivate: [storeGuestGuard],
    title: 'Forgot password · SariStone',
    loadComponent: () => import('./pages/store/forgot-password/store-forgot-password.component').then((m) => m.StoreForgotPasswordComponent),
  },
  {
    path: 'store/reset-password',
    canActivate: [storeGuestGuard],
    title: 'Reset password · SariStone',
    loadComponent: () => import('./pages/store/reset-password/store-reset-password.component').then((m) => m.StoreResetPasswordComponent),
  },
  // Helper sign-in page
  {
    path: 'helper/login',
    canActivate: [helperGuestGuard],
    title: 'Helper sign in · SariStone',
    loadComponent: () => import('./pages/helper/login/helper-login.component').then((m) => m.HelperLoginComponent),
  },
  // Helper app: Home, Sell and Products only.
  {
    path: 'helper',
    component: HelperLayoutComponent,
    canActivate: [helperGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        title: 'Home · SariStone',
        loadComponent: () => import('./pages/helper/dashboard/helper-dashboard.component').then((m) => m.HelperDashboardComponent),
      },
      {
        path: 'sell',
        title: 'Sell · SariStone',
        loadComponent: () => import('./pages/store/sell/sell.component').then((m) => m.SellComponent),
      },
      {
        path: 'products',
        title: 'Products · SariStone',
        loadComponent: () => import('./pages/store/products/products.component').then((m) => m.ProductsComponent),
      },
    ],
  },
  // Store app (bottom navigation on a phone)
  {
    path: 'store',
    component: StoreLayoutComponent,
    canActivate: [storeGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        title: 'Home · SariStone',
        loadComponent: () => import('./pages/store/dashboard/store-dashboard.component').then((m) => m.StoreDashboardComponent),
      },
      {
        path: 'sell',
        title: 'Sell · SariStone',
        loadComponent: () => import('./pages/store/sell/sell.component').then((m) => m.SellComponent),
      },
      {
        path: 'products',
        title: 'Products · SariStone',
        loadComponent: () => import('./pages/store/products/products.component').then((m) => m.ProductsComponent),
      },
      {
        path: 'utang',
        title: 'Utang · SariStone',
        loadComponent: () => import('./pages/store/utang/utang.component').then((m) => m.UtangComponent),
      },
      {
        path: 'suppliers',
        title: 'Suppliers · SariStone',
        loadComponent: () => import('./pages/store/suppliers/suppliers.component').then((m) => m.SuppliersComponent),
      },
      {
        path: 'expenses',
        title: 'Expenses · SariStone',
        loadComponent: () => import('./pages/store/expenses/expenses.component').then((m) => m.ExpensesComponent),
      },
      {
        path: 'reports',
        title: 'Reports · SariStone',
        loadComponent: () => import('./pages/store/reports/store-reports.component').then((m) => m.StoreReportsComponent),
      },
      {
        path: 'plans',
        title: 'My plan · SariStone',
        loadComponent: () => import('./pages/store/plans/store-plans.component').then((m) => m.StorePlansComponent),
      },
      {
        path: 'payments',
        title: 'Payments · SariStone',
        loadComponent: () => import('./pages/store/payments/store-payments.component').then((m) => m.StorePaymentsComponent),
      },
      {
        path: 'profile',
        title: 'My store · SariStone',
        loadComponent: () => import('./pages/store/profile/store-profile.component').then((m) => m.StoreProfileComponent),
      },
    ],
  },
  // Admin console
  {
    path: '',
    component: AdminLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'overview', pathMatch: 'full' },
      {
        path: 'overview',
        title: 'Overview · SariStone Admin',
        loadComponent: () => import('./pages/admin/overview/overview.component').then((m) => m.OverviewComponent),
      },
      {
        path: 'stores',
        title: 'Stores · SariStone Admin',
        loadComponent: () => import('./pages/admin/stores/stores.component').then((m) => m.StoresComponent),
      },
      {
        path: 'plans',
        title: 'Plans & Packages · SariStone Admin',
        loadComponent: () => import('./pages/admin/plans/plans.component').then((m) => m.PlansComponent),
      },
      {
        path: 'subscriptions',
        title: 'Subscriptions · SariStone Admin',
        loadComponent: () => import('./pages/admin/subscriptions/subscriptions.component').then((m) => m.SubscriptionsComponent),
      },
      {
        path: 'payments',
        title: 'Payments & Invoices · SariStone Admin',
        loadComponent: () => import('./pages/admin/payments/payments.component').then((m) => m.PaymentsComponent),
      },
      {
        path: 'reports',
        title: 'Reports · SariStone Admin',
        loadComponent: () => import('./pages/admin/reports/reports.component').then((m) => m.ReportsComponent),
      },
      {
        path: 'announcements',
        title: 'Announcements · SariStone Admin',
        loadComponent: () => import('./pages/admin/announcements/announcements.component').then((m) => m.AnnouncementsComponent),
      },
      {
        path: 'activity',
        title: 'Activity log · SariStone Admin',
        loadComponent: () => import('./pages/admin/activity/activity.component').then((m) => m.ActivityComponent),
      },
      {
        path: 'settings',
        title: 'Settings · SariStone Admin',
        loadComponent: () => import('./pages/admin/settings/settings.component').then((m) => m.SettingsComponent),
      },
      {
        path: 'admin-account',
        canActivate: [superUserGuard],
        title: 'Admin account · SariStone Admin',
        loadComponent: () => import('./pages/admin/admin-account/admin-account.component').then((m) => m.AdminAccountComponent),
      },
    ],
  },
  { path: '**', redirectTo: '/store/login' },
];
