// Server-side cart cookie access. Use readCart() in Server Components; writeCart() only in
// Server Actions / Route Handlers (cookies are read-only during render).
import "server-only";
import { cookies } from "next/headers";
import { CART_COOKIE, parseCart, serializeCart } from "./cart-codec";
import type { CartState } from "./types";

export async function readCart(): Promise<CartState> {
  const jar = await cookies();
  return parseCart(jar.get(CART_COOKIE)?.value);
}

export async function writeCart(cart: CartState): Promise<void> {
  const jar = await cookies();
  jar.set(CART_COOKIE, serializeCart(cart), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearCart(): Promise<void> {
  const jar = await cookies();
  jar.delete(CART_COOKIE);
}
