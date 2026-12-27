export interface SiteLink {
  href: string;
  label: string;
}

export const MAIN_LINKS: SiteLink[] = [
  { href: '/', label: 'Início' },
  { href: '/esperando', label: 'Estou esperando' },
  { href: '/monitorar', label: 'Pedir acompanhamento' },
  { href: '/meus-pedidos', label: 'Meus pedidos' },
];

export const LEGAL_LINKS: SiteLink[] = [
  { href: '/privacidade', label: 'Política de Privacidade' },
  { href: '/termos', label: 'Termos de Uso' },
];
