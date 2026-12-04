import { FunctionsHttpError } from '@supabase/supabase-js';

import { isNetworkError, withTimeout } from './connection';
import demoRecipes from './fixtures/demo-recipes.json';
import { makeProductKey } from './items';
import type { TypedSupabaseClient } from './supabase';

/** One recipe (contract of the `suggest-recipes` edge function, issue #9). */
export type Recipe = {
  title: string;
  minutes: number;
  ingredientsOwned: string[];
  ingredientsMissing: string[];
  usesExpiring: string[];
  steps: string[];
};

export type RecipeLanguage = 'en' | 'ro';

export type RecipeErrorKind = 'busy' | 'failed' | 'offline';

/** The AI takes 10-20 s; past this the connection is treated as gone. */
export const RECIPE_TIMEOUT_MS = 45_000;

export const OFFLINE_RECIPES_MESSAGE = "You're offline. New recipes need an internet connection.";

/** A failure with a message that can be shown to the user as is. */
export class RecipeError extends Error {
  constructor(
    readonly kind: RecipeErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'RecipeError';
  }
}

/** Maps a `suggest-recipes` HTTP status to what the user should do. */
export function recipeErrorFromStatus(status: number | undefined): RecipeError {
  if (status === 503 || status === 429) {
    return new RecipeError('busy', 'The recipe AI is busy right now. Try again in a minute.');
  }
  return new RecipeError('failed', 'Could not get recipes this time. Please try again.');
}

export interface RecipeService {
  suggest(options: { maxRecipes?: number; language?: RecipeLanguage }): Promise<Recipe[]>;
}

function isRecipe(r: unknown): r is Recipe {
  const x = r as Recipe;
  return (
    !!x &&
    typeof x.title === 'string' &&
    typeof x.minutes === 'number' &&
    [x.ingredientsOwned, x.ingredientsMissing, x.usesExpiring, x.steps].every(Array.isArray)
  );
}

export function supabaseRecipeService(client: Pick<TypedSupabaseClient, 'functions'>): RecipeService {
  return {
    async suggest({ maxRecipes = 3, language = 'en' }) {
      let result;
      try {
        result = await withTimeout(
          client.functions.invoke<{ recipes: unknown[] }>('suggest-recipes', { body: { maxRecipes, language } }),
          RECIPE_TIMEOUT_MS,
        );
      } catch (e) {
        if (isNetworkError(e)) throw new RecipeError('offline', OFFLINE_RECIPES_MESSAGE);
        throw e;
      }
      const { data, error } = result;
      if (error && !(error instanceof FunctionsHttpError) && isNetworkError(error)) {
        throw new RecipeError('offline', OFFLINE_RECIPES_MESSAGE);
      }
      if (error) {
        const status = error instanceof FunctionsHttpError ? (error.context as Response).status : undefined;
        throw recipeErrorFromStatus(status);
      }
      if (!data || !Array.isArray(data.recipes)) throw recipeErrorFromStatus(undefined);
      return data.recipes.filter(isRecipe);
    },
  };
}

/**
 * Offline / demo mode: the saved recipes for the demo fridge (same as the edge
 * function's DEMO_MODE fixture), without calling the AI.
 */
export function demoRecipeService(delayMs = 1200): RecipeService {
  return {
    async suggest({ maxRecipes = 3 }) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return (demoRecipes.recipes as Recipe[]).slice(0, maxRecipes);
    },
  };
}

/**
 * The fridge item a recipe ingredient refers to. Names match when one product key
 * contains the other ("lapte" ↔ "Lapte Zuzu 1.5%"), the same rule the function uses.
 */
export function findItemFor<T extends { name: string }>(ingredient: string, items: T[]): T | undefined {
  const key = makeProductKey(ingredient);
  if (!key) return undefined;
  return (
    items.find((i) => makeProductKey(i.name) === key) ??
    items.find((i) => {
      const k = makeProductKey(i.name);
      return k.includes(key) || key.includes(k);
    })
  );
}
