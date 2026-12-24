import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/lib/stores/useAuthStore';
import WelcomeOverlay from './WelcomeOverlay';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const CurrentPath = () => <p>{useLocation().pathname}</p>;

const renderOverlay = () =>
  render(
    <MemoryRouter>
      <WelcomeOverlay onDismiss={vi.fn()} onComplete={vi.fn()} />
      <CurrentPath />
    </MemoryRouter>
  );

describe('WelcomeOverlay login button', () => {
  afterEach(() => {
    cleanup();
    useAuthStore.setState({ currentUser: null });
  });

  it('opens the login page when nobody is logged in', async () => {
    renderOverlay();
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(screen.getByText('/login')).toBeInTheDocument());
  });

  it('becomes a dashboard button when someone is logged in', async () => {
    useAuthStore.setState({ currentUser: { id: 'admin-1', isAdmin: true } });
    renderOverlay();
    expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }));
    await waitFor(() => expect(screen.getByText('/admin')).toBeInTheDocument());
  });
});
