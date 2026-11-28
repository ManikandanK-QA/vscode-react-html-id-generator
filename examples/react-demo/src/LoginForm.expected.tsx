import React, { useState } from 'react';

interface LoginFormProps {
    onSubmit: (email: string) => void;
}

export function LoginForm({ onSubmit }: LoginFormProps) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    return (
        <form
            className="p-6 login-form"
            onSubmit={(event) => {
                event.preventDefault();
                onSubmit(email);
            }}
            data-testid="form-login"
        >
            <h1 data-testid="h1-welcome-back">Welcome back</h1>

            <label htmlFor="email" data-testid="label-email-address">Email address</label>
            <input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
            />

            <label htmlFor="password" data-testid="label-password">Password</label>
            <input
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                data-testid="input-enter-your-password"
            />

            <button type="submit" className="btn btn-primary" disabled={!email || !password} data-testid="button-sign-in">
                Sign in
            </button>

            <a href="/forgot-password" data-testid="a-forgot-password">Forgot password?</a>
        </form>
    );
}
