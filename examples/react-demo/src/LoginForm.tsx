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
        >
            <h1>Welcome back</h1>

            <label htmlFor="email">Email address</label>
            <input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
            />

            <label htmlFor="password">Password</label>
            <input
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
            />

            <button type="submit" className="btn btn-primary" disabled={!email || !password}>
                Sign in
            </button>

            <a href="/forgot-password">Forgot password?</a>
        </form>
    );
}
