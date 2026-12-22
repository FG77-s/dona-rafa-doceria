import { describe, expect, it } from 'vitest';
import {
  isValidCep,
  isValidCpf,
  isValidEmail,
  isValidPhone,
  maskCep,
  maskCpf,
  maskPhone,
  validateRegistration,
} from './validation';

describe('isValidCpf', () => {
  it('aceita CPFs válidos (com e sem máscara)', () => {
    expect(isValidCpf('52998224725')).toBe(true);
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('11144477735')).toBe(true);
  });

  it('rejeita CPFs inválidos', () => {
    expect(isValidCpf('52998224724')).toBe(false);
    expect(isValidCpf('11111111111')).toBe(false);
    expect(isValidCpf('00000000000')).toBe(false);
    expect(isValidCpf('1234567890')).toBe(false);
    expect(isValidCpf('')).toBe(false);
    expect(isValidCpf('abc')).toBe(false);
  });
});

describe('outros validadores', () => {
  it('e-mail', () => {
    expect(isValidEmail('maria@exemplo.com')).toBe(true);
    expect(isValidEmail('maria@exemplo')).toBe(false);
    expect(isValidEmail('maria.exemplo.com')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });

  it('celular', () => {
    expect(isValidPhone('(11) 98765-4321')).toBe(true);
    expect(isValidPhone('1133334444')).toBe(true);
    expect(isValidPhone('1198765')).toBe(false);
    expect(isValidPhone('')).toBe(false);
  });

  it('CEP', () => {
    expect(isValidCep('01310-100')).toBe(true);
    expect(isValidCep('01310100')).toBe(true);
    expect(isValidCep('0131-100')).toBe(false);
  });
});

describe('máscaras', () => {
  it('CPF', () => {
    expect(maskCpf('52998224725')).toBe('529.982.247-25');
    expect(maskCpf('5299')).toBe('529.9');
    expect(maskCpf('52998224725999')).toBe('529.982.247-25');
  });

  it('celular', () => {
    expect(maskPhone('11987654321')).toBe('(11) 98765-4321');
    expect(maskPhone('1133334444')).toBe('(11) 3333-4444');
    expect(maskPhone('11')).toBe('11');
  });

  it('CEP', () => {
    expect(maskCep('01310100')).toBe('01310-100');
    expect(maskCep('0131')).toBe('0131');
  });
});

describe('validateRegistration', () => {
  const valid = {
    fullName: 'Maria da Silva',
    cpf: '529.982.247-25',
    email: 'maria@exemplo.com',
    phone: '(11) 98765-4321',
    cep: '01310-100',
    consent: true,
  };

  it('aprova dados válidos', () => {
    expect(validateRegistration(valid)).toEqual({});
  });

  it('aponta todos os campos inválidos', () => {
    const errors = validateRegistration({
      fullName: 'M',
      cpf: '111.111.111-11',
      email: 'invalido',
      phone: '123',
      cep: '1',
      consent: false,
    });
    expect(Object.keys(errors).sort()).toEqual(['cep', 'consent', 'cpf', 'email', 'fullName', 'phone']);
  });
});
