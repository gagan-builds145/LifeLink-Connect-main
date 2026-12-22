const DEPARTMENT_TOKEN_KEY = "lifelink.department.token.v1";

export function readDepartmentToken(): string | null {
  try {
    return window.localStorage.getItem(DEPARTMENT_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveDepartmentToken(token: string) {
  try {
    window.localStorage.setItem(DEPARTMENT_TOKEN_KEY, token);
  } catch {
    // The dashboard still works for this page load; the token is only lost on refresh.
  }
}

export function clearDepartmentToken() {
  try {
    window.localStorage.removeItem(DEPARTMENT_TOKEN_KEY);
  } catch {
    // Ignore storage access failures.
  }
}
