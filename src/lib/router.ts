let currentPath = '/';

export function navigate(to: string) {
  currentPath = to;
  window.location.hash = to;
}

export function currentRoute() {
  return currentPath || window.location.hash.replace(/^#/, '') || '/';
}
