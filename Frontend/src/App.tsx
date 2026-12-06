import React from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LoginPage } from './pages/LoginPage';
import { AdminDashboard } from './pages/AdminDashboard';
import { DriverDashboard } from './pages/DriverDashboard';
import { MatiboxLogo } from './components/MatiboxLogo';

const AppRouter: React.FC = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="surface-card rounded-2xl px-8 py-6 flex flex-col items-center gap-4">
          <MatiboxLogo size="lg" subtitle="Warm Meal Logistics & Dispatch" />
          <div
            role="status"
            className="inline-flex items-center gap-2 text-sm font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-primary-text)]" />
            <span>Loading MATiBOX workspace...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return user.role === 'Admin' || user.role === 'Dispatcher' ? (
    <AdminDashboard />
  ) : (
    <DriverDashboard />
  );
};

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
