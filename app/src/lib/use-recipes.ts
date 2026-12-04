import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from './auth';
import { useItems } from './items-store';
import { readJson, writeJson } from './offline-queue';
import { demoRecipeService, RecipeError, supabaseRecipeService, type Recipe, type RecipeService } from './recipes';
import { onReminderInputsChanged } from './reminder-settings';
import { supabase } from './supabase';

/** Set EXPO_PUBLIC_DEMO_RECIPES=true in app/.env to test without using the shared AI quota. */
const forceDemo = process.env.EXPO_PUBLIC_DEMO_RECIPES === 'true';

type Status = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Recipes from the last request, kept while the app runs so switching tabs does not
 * spend another AI request (the free model has a small shared daily quota).
 */
let cache: Recipe[] | null = null;

/** Tests only: forget recipes from earlier tests. */
export function resetRecipeCache(): void {
  cache = null;
}

export type RecipesState = {
  status: Status;
  recipes: Recipe[];
  error: RecipeError | null;
  /** The fridge changed after these recipes were made; offer a refresh. */
  stale: boolean;
  demo: boolean;
  /** Asks the AI for new recipes. */
  refresh: () => Promise<void>;
};

function useRecipeService(override?: RecipeService): { service: RecipeService | null; demo: boolean } {
  const auth = useAuth();
  return useMemo(() => {
    if (override) return { service: override, demo: false };
    if (auth.status === 'loading') return { service: null, demo: false };
    const demo = forceDemo || auth.status !== 'signedIn' || !supabase;
    return { service: demo || !supabase ? demoRecipeService() : supabaseRecipeService(supabase), demo };
  }, [override, auth.status]);
}

/**
 * State for the Recipes tab (issue #10). Fetches once when the tab first opens with
 * food in the fridge; after that only on pull to refresh / "Try again".
 */
export function useRecipes(override?: RecipeService): RecipesState {
  const { service, demo } = useRecipeService(override);
  const { status: itemsStatus, items } = useItems();
  const auth = useAuth();
  const storageKey = auth.status === 'signedIn' && !override ? `smart-fridge:recipes:${auth.userId}` : null;
  const [status, setStatus] = useState<Status>(cache ? 'ready' : 'idle');
  const [recipes, setRecipes] = useState<Recipe[]>(cache ?? []);
  const [error, setError] = useState<RecipeError | null>(null);
  const [stale, setStale] = useState(false);
  const requestId = useRef(0);

  /** Asks the AI. State changes only when the answer arrives, so effects may call it. */
  const fetchRecipes = useCallback((): Promise<void> => {
    if (!service) return Promise.resolve();
    const id = ++requestId.current;
    return service.suggest({ maxRecipes: 3, language: 'en' }).then(
      (result) => {
        if (id !== requestId.current) return;
        cache = result;
        if (storageKey) writeJson(AsyncStorage, storageKey, result);
        setRecipes(result);
        setStale(false);
        setError(null);
        setStatus('ready');
      },
      (e: unknown) => {
        if (id !== requestId.current) return;
        setError(
          e instanceof RecipeError ? e : new RecipeError('failed', 'Could not get recipes this time. Please try again.'),
        );
        setStatus('error');
      },
    );
  }, [service, storageKey]);

  // Opening the app: show the recipes saved on the phone instead of spending an AI
  // request (works offline too). The fridge may have changed since, so offer a refresh.
  const [restoredKey, setRestoredKey] = useState<string | null>(null);
  useEffect(() => {
    if (cache || !storageKey) return;
    let active = true;
    readJson<Recipe[]>(AsyncStorage, storageKey).then((saved) => {
      if (!active) return;
      if (!cache && saved && saved.length > 0) {
        cache = saved;
        setRecipes(saved);
        setStatus((s) => (s === 'idle' ? 'ready' : s));
        setStale(true);
      }
      setRestoredKey(storageKey);
    });
    return () => {
      active = false;
    };
  }, [storageKey]);
  /** Don't ask the AI before checking for recipes saved on the phone. */
  const restored = !storageKey || restoredKey === storageKey || cache !== null;

  /** Pull to refresh / Try again / Get new recipes. */
  const refresh = useCallback(() => {
    setStatus('loading');
    setError(null);
    return fetchRecipes();
  }, [fetchRecipes]);

  // First visit: ask for recipes once the fridge has loaded and has something in it.
  const hasFood = itemsStatus === 'ready' && items.length > 0;
  const autoStarted = useRef(false);
  useEffect(() => {
    if (status !== 'idle' || !hasFood || !service || !restored || autoStarted.current) return;
    autoStarted.current = true;
    fetchRecipes();
  }, [status, hasFood, service, restored, fetchRecipes]);

  // Eating, wasting or adding food makes the recipes out of date.
  useEffect(
    () =>
      onReminderInputsChanged(() => {
        if (cache) setStale(true);
      }),
    [],
  );

  // Until the first answer arrives, a fridge with food means "loading".
  const shownStatus: Status = status === 'idle' && hasFood ? 'loading' : status;

  return { status: shownStatus, recipes, error, stale, demo, refresh };
}
