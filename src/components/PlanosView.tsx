import React from 'react';
import { Crown, Sparkles, Check, Lock, MessageCircle, ArrowRight, ShieldCheck, Zap } from 'lucide-react';
import { PlanoAssinatura } from '../types';

interface PlanosViewProps {
  currentPlan?: PlanoAssinatura;
  onGoToWhatsAppChangeRequest?: () => void;
}

export const PlanosView: React.FC<PlanosViewProps> = ({
  currentPlan = 'plus',
  onGoToWhatsAppChangeRequest,
}) => {
  const whatsappNumber = '5534998162286';
  const whatsappMessage = encodeURIComponent('Olá, gostaria de estar mudando o plano do meu MenuJunior');
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${whatsappMessage}`;

  const handleMudarPlano = () => {
    if (onGoToWhatsAppChangeRequest) {
      onGoToWhatsAppChangeRequest();
    } else {
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="flex-1 bg-stone-50 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Cabeçalho */}
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 text-orange-700 text-xs font-bold tracking-wide uppercase">
            <Sparkles className="w-3.5 h-3.5 text-orange-600" />
            <span>Assinaturas MenuJunior</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
            Escolha o plano ideal para a sua operação
          </h1>
          <p className="text-sm text-stone-500">
            Compare os recursos disponíveis e solicite a mudança de plano a qualquer momento pelo WhatsApp de suporte.
          </p>

          {/* Botão de Destaque Mudar Plano */}
          <div className="pt-2">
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
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-sm font-bold shadow-md shadow-emerald-700/20 transition-all cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 fill-white" />
              <span>Mudar Plano</span>
              <ArrowRight className="w-4 h-4" />
            </a>
            <p className="text-[11px] text-stone-400 mt-1.5">
              Fale direto com nossa equipe pelo WhatsApp oficial: +55 (34) 99816-2286
            </p>
          </div>
        </div>

        {/* Grade de Comparação dos Planos */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* Card: Plano Básico */}
          <div
            className={`rounded-2xl border p-6 sm:p-7 flex flex-col justify-between transition-all bg-white ${
              currentPlan === 'basico'
                ? 'border-stone-900 ring-2 ring-stone-900 shadow-md'
                : 'border-stone-200 shadow-xs hover:border-stone-300'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-stone-100 text-stone-700 flex items-center justify-center font-bold">
                    <Zap className="w-5 h-5 text-stone-600" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-stone-900">Plano Básico</h3>
                    <p className="text-xs text-stone-500">Operação Essencial de Pedidos</p>
                  </div>
                </div>
                {currentPlan === 'basico' && (
                  <span className="px-2.5 py-1 rounded-full bg-stone-900 text-white text-[11px] font-bold">
                    Plano Atual
                  </span>
                )}
              </div>

              <div className="mt-5 pb-5 border-b border-stone-100">
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl sm:text-3xl font-extrabold text-stone-900">Básico</span>
                  <span className="text-xs text-stone-500">/ recursos fundamentais</span>
                </div>
                <p className="text-xs text-stone-500 mt-1">
                  Ideal para restaurantes focados em receber e despachar pedidos com cardápio online direto.
                </p>
              </div>

              {/* Lista de Recursos */}
              <div className="mt-5 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  O que está incluso:
                </p>
                <ul className="space-y-2.5 text-xs text-stone-700">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Gestão de Pedidos (Kanban):</strong> fluxo completo de pedidos em andamento, finalizados e cancelados</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Cardápio Digital:</strong> produtos, fotos, categorias e opções adicionais</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Configurações da Loja:</strong> horários, taxas de entrega e controle de abertura/fechamento</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Link Público do Cardápio:</strong> acesso direto para clientes pedirem online</span>
                  </li>
                </ul>

                <p className="text-xs font-bold uppercase tracking-wider text-stone-400 pt-3">
                  Bloqueado neste plano:
                </p>
                <ul className="space-y-2 text-xs text-stone-500">
                  <li className="flex items-center gap-2.5 line-through decoration-stone-400">
                    <Lock className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                    <span>Aba Clientes (CRM & Histórico)</span>
                  </li>
                  <li className="flex items-center gap-2.5 line-through decoration-stone-400">
                    <Lock className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                    <span>Aba Promoções & Fidelidade (Pontos e Campanhas)</span>
                  </li>
                  <li className="flex items-center gap-2.5 line-through decoration-stone-400">
                    <Lock className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                    <span>Aba WhatsApp (Disparos e Chat em Tempo Real)</span>
                  </li>
                  <li className="flex items-center gap-2.5 line-through decoration-stone-400">
                    <Lock className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                    <span>Aba Juninho (Assistente Virtual WhatsApp & Automações)</span>
                  </li>
                  <li className="flex items-center gap-2.5 line-through decoration-stone-400">
                    <Lock className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                    <span>Aba Avaliações (Feedbacks de Clientes & Métricas)</span>
                  </li>
                  <li className="flex items-center gap-2.5 line-through decoration-stone-400">
                    <Lock className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                    <span>Funções "Retirar no local" e "Atendimento em Mesa"</span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-8 pt-5 border-t border-stone-100">
              <button
                type="button"
                onClick={handleMudarPlano}
                className="w-full py-2.5 px-4 rounded-xl border border-stone-300 hover:bg-stone-100 text-stone-800 text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                <span>Mudar Plano via WhatsApp</span>
              </button>
            </div>
          </div>

          {/* Card: Plano Plus */}
          <div
            className={`rounded-2xl border p-6 sm:p-7 flex flex-col justify-between transition-all relative bg-gradient-to-b from-orange-50/40 via-white to-white ${
              currentPlan === 'plus'
                ? 'border-orange-500 ring-2 ring-orange-500 shadow-lg shadow-orange-500/10'
                : 'border-orange-300 shadow-sm hover:border-orange-400'
            }`}
          >
            {/* Tag Recomendado / Completo */}
            <div className="absolute -top-3 right-6 bg-gradient-to-r from-orange-600 to-amber-600 text-white text-[11px] font-black uppercase tracking-wider px-3 py-0.5 rounded-full shadow-sm flex items-center gap-1">
              <Crown className="w-3 h-3" />
              <span>Acesso Total</span>
            </div>

            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center font-bold shadow-xs">
                    <Crown className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-stone-900 flex items-center gap-1.5">
                      Plano Plus
                      <Sparkles className="w-4 h-4 text-orange-500" />
                    </h3>
                    <p className="text-xs text-orange-600 font-semibold">Tudo Liberado no Sistema</p>
                  </div>
                </div>
                {currentPlan === 'plus' && (
                  <span className="px-2.5 py-1 rounded-full bg-orange-600 text-white text-[11px] font-bold">
                    Plano Atual
                  </span>
                )}
              </div>

              <div className="mt-5 pb-5 border-b border-stone-100">
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl sm:text-3xl font-extrabold text-stone-900">Plus</span>
                  <span className="text-xs text-stone-500">/ 100% das áreas do site</span>
                </div>
                <p className="text-xs text-stone-600 mt-1">
                  A experiência completa para fidelizar clientes, criar campanhas e vender muito mais.
                </p>
              </div>

              {/* Lista de Recursos */}
              <div className="mt-5 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-orange-700">
                  Todas as áreas liberadas:
                </p>
                <ul className="space-y-2.5 text-xs text-stone-800">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Todas as funções do Plano Básico</strong> (Pedidos, Cardápio, Configurações e Link Público)</span>
                  </li>
                  <li className="flex items-start gap-2.5 bg-orange-50/80 p-2 rounded-lg border border-orange-100">
                    <ShieldCheck className="w-4 h-4 text-orange-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Aba Clientes (CRM Completo):</strong> cadastro de clientes, histórico de compras, métricas e ticket médio</span>
                  </li>
                  <li className="flex items-start gap-2.5 bg-orange-50/80 p-2 rounded-lg border border-orange-100">
                    <ShieldCheck className="w-4 h-4 text-orange-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Aba Promoções & Fidelidade:</strong> programa de cashback/pontos, campanhas promocionais e cupons</span>
                  </li>
                  <li className="flex items-start gap-2.5 bg-orange-50/80 p-2 rounded-lg border border-orange-100">
                    <ShieldCheck className="w-4 h-4 text-orange-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Aba WhatsApp & Juninho:</strong> chat em tempo real, assistente virtual inteligente e notificações automáticas</span>
                  </li>
                  <li className="flex items-start gap-2.5 bg-orange-50/80 p-2 rounded-lg border border-orange-100">
                    <ShieldCheck className="w-4 h-4 text-orange-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Aba Avaliações:</strong> sistema de pontuação por estrelas, elogios e feedbacks reais de clientes</span>
                  </li>
                  <li className="flex items-start gap-2.5 bg-orange-50/80 p-2 rounded-lg border border-orange-100">
                    <ShieldCheck className="w-4 h-4 text-orange-600 flex-shrink-0 mt-0.5" />
                    <span><strong>Retirar no Local & Atendimento em Mesa:</strong> todas as modalidades liberadas nas configurações</span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-8 pt-5 border-t border-stone-100">
              <button
                type="button"
                onClick={handleMudarPlano}
                className="w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm shadow-orange-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Mudar Plano</span>
              </button>
            </div>
          </div>
        </div>

        {/* Banner Informativo de Suporte */}
        <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-stone-900">Dúvidas sobre os planos?</h4>
              <p className="text-xs text-stone-500">
                Fale agora com nosso atendimento no WhatsApp <strong>+55 (34) 99816-2286</strong> para ativar recursos ou alterar sua assinatura.
              </p>
            </div>
          </div>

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
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold transition-colors cursor-pointer flex-shrink-0"
          >
            <span>Falar no WhatsApp</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
};
