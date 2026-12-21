/** The signed-in account behind a request, resolved from its session (BACKEND.md §4.2). */
export interface Actor {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
}
