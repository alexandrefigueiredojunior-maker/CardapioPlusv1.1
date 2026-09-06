import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { RestaurantUser, Restaurante, UsuarioEmpresa } from '../types';
import { supabase, isSupabaseConfigured, fetchUserSessionData, logoutUser } from '../lib/supabase';

interface RestaurantContextType {
  currentUser: RestaurantUser | null;
  vinculo: UsuarioEmpresa | null;
  restaurante: Restaurante | null;
  isLoading: boolean;
  error: string | null;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  updateRestaurante: (updated: Restaurante) => void;
  setCurrentSession: (user: RestaurantUser, vinculo?: UsuarioEmpresa | null, restaurante?: Restaurante | null) => void;
}

const RestaurantContext = createContext<RestaurantContextType | undefined>(undefined);

export const RestaurantProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<RestaurantUser | null>(null);
  const [vinculo, setVinculo] = useState<UsuarioEmpresa | null>(null);
  const [restaurante, setRestaurante] = useState<Restaurante | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Referência para evitar múltiplas execuções simultâneas de fetchUserSessionData (anti-race condition)
  const inFlightPromiseRef = useRef<Promise<void> | null>(null);

  const loadSession = useCallback(async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) {
      setIsLoading(false);
      return;
    }

    // Se já houver uma busca de sessão em andamento, aguarda a mesma Promise
    if (inFlightPromiseRef.current) {
      return inFlightPromiseRef.current;
    }

    const sessionPromise = (async () => {
      try {
        setIsLoading(true);
        setError(null);
        const sessionData = await fetchUserSessionData();

        setCurrentUser(sessionData.currentUser);
        setVinculo(sessionData.vinculo);
        setRestaurante(sessionData.restaurante);
      } catch (err: any) {
        console.error('Erro ao carregar sessão e dados do restaurante:', err);
        setError(err?.message || 'Falha ao carregar perfil do restaurante.');
        setCurrentUser(null);
        setVinculo(null);
        setRestaurante(null);
        throw err;
      } finally {
        setIsLoading(false);
        inFlightPromiseRef.current = null;
      }
    })();

    inFlightPromiseRef.current = sessionPromise;
    return sessionPromise;
  }, []);

  // 1. Inicializar sessão ao montar o Provider
  useEffect(() => {
    loadSession().catch((err) => {
      console.warn('Sessão inicial não ativa ou pendente de login:', err?.message || err);
    });

    if (!supabase) return;

    // 2. Ouvinte de mudanças na autenticação do Supabase (Login, Logout, Token refresh)
    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT' || !session) {
        setCurrentUser(null);
        setVinculo(null);
        setRestaurante(null);
        setIsLoading(false);
        setError(null);
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        loadSession().catch((err) => {
          console.error('Erro ao recarregar sessão no onAuthStateChange:', err);
        });
      }
    });

    return () => {
      authListener?.subscription.unsubscribe();
    };
  }, [loadSession]);

  const handleLogout = useCallback(async () => {
    try {
      setIsLoading(true);
      await logoutUser();
      setCurrentUser(null);
      setVinculo(null);
      setRestaurante(null);
      setError(null);
    } catch (err) {
      console.error('Erro ao fazer logout:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleUpdateRestaurante = useCallback((updated: Restaurante) => {
    console.log('[RestaurantContext] updateRestaurante chamado:', updated);
    // Sempre define o novo objeto para disparar a reatividade de componentes observadores
    setRestaurante({ ...updated });
    setCurrentUser((prev) => {
      if (!prev) return null;
      if (prev.restaurantName === updated.nome && prev.restaurantLogoUrl === updated.logo_url) {
        return prev;
      }
      const updatedUser = {
        ...prev,
        restaurantName: updated.nome,
        restaurantLogoUrl: updated.logo_url,
      };
      console.log('[RestaurantContext] Estado currentUser sendo atualizado:', updatedUser);
      return updatedUser;
    });
  }, []);

  const setCurrentSession = useCallback((
    user: RestaurantUser,
    vinculoData?: UsuarioEmpresa | null,
    restauranteData?: Restaurante | null
  ) => {
    setCurrentUser(user);
    if (vinculoData !== undefined) setVinculo(vinculoData);
    if (restauranteData !== undefined) setRestaurante(restauranteData);
    setIsLoading(false);
  }, []);

  return (
    <RestaurantContext.Provider
      value={{
        currentUser,
        vinculo,
        restaurante,
        isLoading,
        error,
        refreshSession: loadSession,
        logout: handleLogout,
        updateRestaurante: handleUpdateRestaurante,
        setCurrentSession,
      }}
    >
      {children}
    </RestaurantContext.Provider>
  );
};

export const useRestaurant = (): RestaurantContextType => {
  const context = useContext(RestaurantContext);
  if (!context) {
    throw new Error('useRestaurant deve ser usado dentro de um RestaurantProvider');
  }
  return context;
};
