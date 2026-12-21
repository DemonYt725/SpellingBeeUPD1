export function validateUsername(username: string): string | null {
  if (!/^[A-Za-z0-9]{3,16}$/.test(username)) {
    return "Username must be 3–16 English letters or numbers.";
  }
  if (username.toLowerCase() === "owner") {
    return "This username is reserved.";
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (
    password.length < 3 ||
    password.length > 24 ||
    !/^[A-Za-z0-9]+$/.test(password)
  ) {
    return "Password must be 3–24 English letters or numbers.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must contain at least one capital letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must contain at least one number.";
  }
  return null;
}
