export type RegistrationFields = {
  fullName: string;
  cpf: string;
  email: string;
  phone: string;
  cep: string;
  consent: boolean;
};

export type RegistrationErrors = Partial<Record<keyof RegistrationFields, string>>;

export function digitsOnly(value: string): string {
  return value.replace(/\D+/g, '');
}

export function isValidCpf(value: string): boolean {
  const cpf = digitsOnly(value);
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  const calcCheckDigit = (length: number): number => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) {
      sum += Number(cpf[i]) * (length + 1 - i);
    }
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };

  return calcCheckDigit(9) === Number(cpf[9]) && calcCheckDigit(10) === Number(cpf[10]);
}

export function isValidEmail(value: string): boolean {
  const email = value.trim().toLowerCase();
  if (email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function isValidPhone(value: string): boolean {
  const digits = digitsOnly(value);
  return digits.length === 10 || digits.length === 11;
}

export function isValidCep(value: string): boolean {
  return /^[0-9]{5}-?[0-9]{3}$/.test(value.trim());
}

export function isValidFullName(value: string): boolean {
  const name = value.trim();
  return name.length >= 2 && name.length <= 120;
}

export function validateRegistration(fields: RegistrationFields): RegistrationErrors {
  const errors: RegistrationErrors = {};

  if (!isValidFullName(fields.fullName)) {
    errors.fullName = 'Informe seu nome completo.';
  }
  if (!isValidCpf(fields.cpf)) {
    errors.cpf = 'CPF inválido. Confira os 11 dígitos.';
  }
  if (!isValidEmail(fields.email)) {
    errors.email = 'E-mail inválido.';
  }
  if (!isValidPhone(fields.phone)) {
    errors.phone = 'Celular inválido. Use DDD + número (10 ou 11 dígitos).';
  }
  if (!isValidCep(fields.cep)) {
    errors.cep = 'CEP inválido. Use o formato 00000-000.';
  }
  if (!fields.consent) {
    errors.consent = 'É necessário aceitar a política de privacidade (LGPD).';
  }

  return errors;
}

export function maskCpf(value: string): string {
  const d = digitsOnly(value).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function maskPhone(value: string): string {
  const d = digitsOnly(value).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function maskCep(value: string): string {
  const d = digitsOnly(value).slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}
