import React from 'react';
import { Lock, ArrowRight, MessageCircle, Sparkles } from 'lucide-react';
import { ActiveTab } from '../types';

interface PlanoBloqueadoViewProps {
  tabName: 'clientes' | 'promocoes' | 'whatsapp' | 'avaliacoes' | 'juninho' | 'pixels';
  onNavigateToPlanos: () => void;
  onGoToWhatsAppChangeRequest?: () => void;
}

const TAB_TITLES: Record<string, { title: string; desc: string }> = {
  clientes: {
    title: 'Gestão de Clientes (CRM)',
    desc: 'O cadastro de clientes, análise de ticket médio e histórico de compras estão disponíveis exclusivamente no Plano Plus.',
  },
  promocoes: {
    title: 'Cupons & Fidelidade',
    desc: 'O programa de pontos, cupons de desconto e campanhas promocionais estão disponíveis exclusivamente no Plano Plus.',
  },
  whatsapp: {
    title: 'Integração com WhatsApp',
    desc: 'Os disparos de mensagens automáticas, conexão direta e chat em tempo real estão disponíveis exclusivamente no Plano Plus.',
  },
  avaliacoes: {
    title: 'Avaliações de Clientes',
    desc: 'O sistema de avaliação de pedidos, comentários e métricas de satisfação dos clientes estão disponíveis exclusivamente no Plano Plus.',
  },
  juninho: {
    title: 'Assistente Virtual Juninho',
    desc: 'O assistente inteligente Juninho, respostas automáticas com IA e notificações de pedidos estão disponíveis exclusivamente no Plano Plus.',
  },
  pixels: {
    title: 'Pixels e Conversões',
    desc: 'A integração com Meta Pixel e API de Conversões (CAPI) para rastreamento de eventos e anúncios está disponível exclusivamente no Plano Plus.',
  },
};

export const PlanoBloqueadoView: React.FC<PlanoBloqueadoViewProps> = ({
  tabName,
  onNavigateToPlanos,
  onGoToWhatsAppChangeRequest,
}) => {
  const info = TAB_TITLES[tabName] || {
    title: 'Recurso Exclusivo',
    desc: 'Esta área faz parte dos recursos avançados do Plano Plus.',
  };

  const whatsappNumber = '5534998162286';
  const whatsappMessage = encodeURIComponent('Olá, gostaria de estar mudando o plano do meu MenuJunior');
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${whatsappMessage}`;

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-stone-50 min-h-[calc(100vh-80px)]">
      <div className="max-w-md bg-white p-8 sm:p-10 rounded-2xl border border-stone-200/90 shadow-sm">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-4 shadow-2xs">
          <Lock className="w-7 h-7 text-amber-600" />
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100/70 text-amber-800 text-xs font-bold uppercase tracking-wider mb-3">
          <Sparkles className="w-3.5 h-3.5 text-amber-600" />
          <span>Disponível no Plano Plus</span>
        </div>

        <h2 className="text-xl font-bold text-stone-900 tracking-tight">
          {info.title}
        </h2>

        <p className="mt-2.5 text-xs sm:text-sm text-stone-500 leading-relaxed">
          {info.desc}
        </p>

        <div className="mt-6 pt-5 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onNavigateToPlanos}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition-all shadow-sm shadow-orange-600/30 cursor-pointer"
          >
            <span>Ver Planos</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (onGoToWhatsAppChangeRequest) {
                e.preventDefault();
                onGoToWhatsAppChangeRequest();
              }
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5 fill-white" />
            <span>Mudar Plano</span>
          </a>
        </div>
      </div>
    </div>
  );
};
