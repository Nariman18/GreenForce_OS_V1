'use client';

import { isStaff, type LoginRequest, LoginRequestSchema } from '@greenforce/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { useHealth, useLogin } from '@/lib/queries';

const safeNext = (value: string | null) =>
  value && value.startsWith('/') && !value.startsWith('//') ? value : null;

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const login = useLogin();
  // Warms the API while the user types (CTO feedback P1-05): a cold container starts before the first sign-in.
  const health = useHealth();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginRequest>({
    resolver: zodResolver(LoginRequestSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit((values) =>
    login.mutate(values, {
      // Without an explicit destination, Green Wave staff start in the review console and clients on their projects.
      onSuccess: (user) =>
        router.replace(safeNext(params.get('next')) ?? (isStaff(user.role) ? '/admin' : '/')),
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 space-y-4">
      {health.isPending && (
        <p role="status" className="text-xs text-muted">
          Connecting to GreenForce…
        </p>
      )}
      {health.isError && (
        <Alert tone="warning">
          The server is not responding yet ({health.error.message}).{' '}
          <button type="button" className="font-medium underline" onClick={() => health.refetch()}>
            Try again
          </button>
        </Alert>
      )}
      {login.isError && <Alert tone="danger">{login.error.message}</Alert>}
      <Field label="Email" error={errors.email?.message}>
        {(props) => (
          <Input
            type="email"
            autoComplete="email"
            placeholder="demo@greenforce.dev"
            {...props}
            {...register('email')}
          />
        )}
      </Field>
      <Field label="Password" error={errors.password?.message}>
        {(props) => (
          <Input type="password" autoComplete="current-password" {...props} {...register('password')} />
        )}
      </Field>
      <Button type="submit" className="w-full" loading={login.isPending || login.isSuccess}>
        Sign in
      </Button>
    </form>
  );
}
