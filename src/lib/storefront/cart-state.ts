// Client-safe state shape for useActionState(addToCart, ADD_TO_CART_INITIAL).
export interface AddToCartState {
  ok: boolean;
  error: string | null;
  /** Increments on each success so the client can flash "Added". */
  seq: number;
}

export const ADD_TO_CART_INITIAL: AddToCartState = { ok: false, error: null, seq: 0 };
