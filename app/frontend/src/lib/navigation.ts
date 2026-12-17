import { Activity, BrainCircuit, FlaskConical, LayoutDashboard, Scaling, Server, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', description: "Vue d'ensemble du parc", icon: LayoutDashboard },
  { to: '/monitoring', label: 'VM Monitoring', description: 'Historique et prévision par VM', icon: Activity },
  { to: '/simulator', label: 'Workload Simulator', description: 'Scénarios et What-if', icon: FlaskConical },
  { to: '/placement', label: 'Intelligent Placement', description: "Placement d'une charge", icon: Server },
  { to: '/autoscaling', label: 'Autoscaling', description: 'Recommandations de capacité', icon: Scaling },
  { to: '/model', label: 'Model Information', description: 'Contrat et évaluation du modèle', icon: BrainCircuit },
];
