// Pantalla de acceso: iniciar sesión o crear cuenta con correo y contraseña.

import { useState, type FormEvent } from 'react';
import { MIN_PASSWORD_LENGTH } from '@expense-tracker/shared';

import { apiErrorMessages, apiErrorsForField, useLogin, useRegister } from '../api/index.js';
import {
  Button,
  Card,
  ERROR_BOX_CLASS,
  Field,
  FIELD_ERROR_CLASS,
  Input,
  LABEL_CLASS,
} from './ui/index.js';

type Mode = 'login' | 'register';

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useLogin();
  const register = useRegister();
  const mutation = mode === 'login' ? login : register;
  const error = mutation.error;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    mutation.mutate({ email, password });
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    login.reset();
    register.reset();
  };

  const emailErrors = apiErrorsForField(error, 'email');
  const passwordErrors = apiErrorsForField(error, 'password');
  // Los errores sin campo (credenciales incorrectas, límite de intentos...) van en un aviso general.
  const generalMessages =
    error && emailErrors.length === 0 && passwordErrors.length === 0 ? apiErrorMessages(error) : [];

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <h1 className="mb-6 text-center text-2xl font-bold tracking-tight text-slate-100">Seguidor de Gastos</h1>
      <Card>
        <h2 className="mb-4 text-lg font-semibold text-slate-50">
          {mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
        </h2>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field>
            <label htmlFor="auth-email" className={LABEL_CLASS}>
              Correo electrónico
            </label>
            <Input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              aria-invalid={emailErrors.length > 0}
              onChange={(e) => {
                setEmail(e.target.value);
              }}
            />
            {emailErrors.map((e) => (
              <p key={e.code} role="alert" className={FIELD_ERROR_CLASS}>
                {e.message}
              </p>
            ))}
          </Field>
          <Field>
            <label htmlFor="auth-password" className={LABEL_CLASS}>
              Contraseña
            </label>
            <Input
              id="auth-password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              aria-invalid={passwordErrors.length > 0}
              onChange={(e) => {
                setPassword(e.target.value);
              }}
            />
            {mode === 'register' && (
              <p className="mt-1 text-xs text-slate-400">Mínimo {MIN_PASSWORD_LENGTH} caracteres.</p>
            )}
            {passwordErrors.map((e) => (
              <p key={e.code} role="alert" className={FIELD_ERROR_CLASS}>
                {e.message}
              </p>
            ))}
          </Field>
          {generalMessages.length > 0 && (
            <div role="alert" className={ERROR_BOX_CLASS}>
              {generalMessages.map((m) => (
                <p key={m}>{m}</p>
              ))}
            </div>
          )}
          <Button type="submit" className="w-full" disabled={mutation.isPending}>
            {mode === 'login' ? 'Entrar' : 'Crear cuenta'}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-300">
          {mode === 'login' ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
          <button
            type="button"
            className="font-medium text-indigo-300 underline hover:text-indigo-200"
            onClick={() => {
              switchMode(mode === 'login' ? 'register' : 'login');
            }}
          >
            {mode === 'login' ? 'Crear cuenta' : 'Iniciar sesión'}
          </button>
        </p>
      </Card>
    </div>
  );
}
