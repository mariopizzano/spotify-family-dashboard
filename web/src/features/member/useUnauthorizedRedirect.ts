import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";

/**
 * Clears a stale client session and redirects to the login page when an API
 * call reports 401. Clearing the user first avoids the PublicOnly guard
 * bouncing the browser back to the member area.
 */
export function useUnauthorizedRedirect(error: unknown): void {
  const { setUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      setUser(null);
      navigate("/login", { replace: true });
    }
  }, [error, setUser, navigate]);
}
