import React, { useState } from 'react';
import {
  UtensilsCrossed,
  Sparkles,
  Smartphone,
  CheckCircle2,
  Clock,
  Printer,
  HeartHandshake,
  Percent,
  TrendingUp,
  MessageCircle,
  ShieldCheck,
  ChevronRight,
  ChevronDown,
  Star,
  LogIn,
  ArrowRight,
  Store,
  Layers,
  Flame,
  Award,
  Zap,
  HelpCircle,
  Menu,
  X,
  PhoneCall,
  Laptop,
  Check,
} from 'lucide-react';

interface LandingPageViewProps {
  onGoToLogin: () => void;
}

export const LandingPageView: React.FC<LandingPageViewProps> = ({ onGoToLogin }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activePreviewTab, setActivePreviewTab] = useState<'cardapio' | 'kds' | 'whatsapp'>('cardapio');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // Número do WhatsApp oficial
  const whatsappNumber = '5534998162286';

  const createWhatsAppUrl = (mensagem: string) => {
    return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(mensagem)}`;
  };

  const defaultTrialUrl = createWhatsAppUrl(
    'Olá! Gostaria de iniciar meu teste grátis por 7 dias do MenuJunior para o meu restaurante.'
  );

  const toggleFaq = (index: number) => {
    setOpenFaqIndex((prev) => (prev === index ? null : index));
  };

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const faqs = [
    {
      q: 'Preciso cadastrar cartão de crédito para testar por 7 dias?',
      a: 'Não! O teste por 7 dias é 100% grátis e sem compromisso. Você não precisa cadastrar cartão de crédito nem pagar nenhuma taxa para começar. Basta nos chamar no WhatsApp para ativarmos seu painel imediatamente.',
    },
    {
      q: 'O MenuJunior cobra alguma porcentagem ou comissão sobre os pedidos?',
      a: 'Zero! Nós cobramos apenas uma assinatura mensal fixa e justa. 100% do valor de cada venda vai diretamente para o seu bolso, sem taxas escondidas, sem intermediação e sem descontos.',
    },
    {
      q: 'O cliente precisa baixar aplicativo para fazer o pedido?',
      a: 'Não! O seu cardápio digital abre direto no navegador do cliente (Chrome, Safari, etc.) através de um link rápido ou QR Code. O cliente escolhe os produtos, adicionais, informa endereço e envia o pedido em segundos.',
    },
    {
      q: 'Consigo imprimir os pedidos em impressora térmica de cupom?',
      a: 'Sim! O MenuJunior possui módulo de impressão térmica otimizado para bobinas de 80mm e 58mm (Cozinha e Balcão). Com 1 clique você imprime a comanda detalhada com itens, adicionais, observações e dados do cliente.',
    },
    {
      q: 'Funciona para Delivery, Retirada no Balcão e Pedidos na Mesa?',
      a: 'Sim! O sistema suporta perfeitamente os três tipos de atendimento. No delivery calcula a taxa de entrega configurada, no balcão avisa quando estiver pronto, e na mesa você pode colocar QR Codes para o cliente pedir diretamente.',
    },
    {
      q: 'Como funciona o programa de fidelidade e cupons de desconto?',
      a: 'Você define a regra de pontos (ex: cada R$ 1 ganha 1 ponto). O cliente acumula pontos a cada pedido concluído. Em caso de cancelamento de pedido, o sistema faz o estorno automático dos pontos e cupons de forma segura.',
    },
    {
      q: 'Preciso de um computador caro para utilizar?',
      a: 'Não! O MenuJunior é 100% em nuvem e responsivo. Você pode gerenciar pedidos pelo seu celular, tablet, notebook ou computador comum sem precisar de equipamentos caros.',
    },
  ];

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col font-sans selection:bg-orange-500/30 selection:text-orange-200">
      {/* Top Banner Alert */}
      <div className="bg-gradient-to-r from-orange-600 via-amber-600 to-orange-600 text-white text-xs sm:text-sm py-2 px-4 text-center font-semibold tracking-wide flex items-center justify-center gap-2 shadow-sm">
        <Sparkles className="w-4 h-4 text-amber-200 animate-pulse" />
        <span>Promoção Especial: Comece com <strong>7 dias grátis</strong> sem taxas e com suporte completo!</span>
        <a
          href={defaultTrialUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden sm:inline-flex items-center gap-1 underline font-bold ml-1 hover:text-amber-100 transition-colors"
        >
          Garantir Vaga <ArrowRight className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Main Header / Navigation */}
      <header className="sticky top-0 z-50 bg-stone-950/85 backdrop-blur-md border-b border-stone-800/80 transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
          {/* Brand Logo */}
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 flex items-center justify-center text-white shadow-lg shadow-orange-600/30 font-extrabold text-lg">
              MJ
            </div>
            <div className="flex flex-col">
              <span className="text-xl sm:text-2xl font-black tracking-tight text-white leading-none">
                Menu<span className="text-orange-500">Junior</span>
              </span>
              <span className="text-[10px] text-stone-400 font-medium uppercase tracking-widest mt-0.5">
                Cardápio & Gestão
              </span>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-stone-300">
            <button
              onClick={() => scrollToSection('recursos')}
              className="hover:text-orange-400 transition-colors cursor-pointer"
            >
              Recursos
            </button>
            <button
              onClick={() => scrollToSection('vantagens')}
              className="hover:text-orange-400 transition-colors cursor-pointer"
            >
              Vantagens
            </button>
            <button
              onClick={() => scrollToSection('demonstracao')}
              className="hover:text-orange-400 transition-colors cursor-pointer"
            >
              Demonstração
            </button>
            <button
              onClick={() => scrollToSection('como-funciona')}
              className="hover:text-orange-400 transition-colors cursor-pointer"
            >
              Como Funciona
            </button>
            <button
              onClick={() => scrollToSection('planos')}
              className="hover:text-orange-400 transition-colors cursor-pointer"
            >
              Planos
            </button>
            <button
              onClick={() => scrollToSection('faq')}
              className="hover:text-orange-400 transition-colors cursor-pointer"
            >
              Dúvidas
            </button>
          </nav>

          {/* Actions: Login & WhatsApp Trial */}
          <div className="hidden sm:flex items-center gap-3.5">
            <button
              onClick={onGoToLogin}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 text-sm font-semibold transition-all hover:border-stone-600 cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-orange-400" />
              <span>Já sou cliente</span>
            </button>

            <a
              href={defaultTrialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-sm font-bold shadow-lg shadow-orange-500/25 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <MessageCircle className="w-4 h-4 fill-white/20" />
              <span>Testar 7 Dias Grátis</span>
            </a>
          </div>

          {/* Mobile Menu Button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2.5 rounded-xl bg-stone-900 border border-stone-800 text-stone-300 hover:text-white"
            aria-label="Abrir menu"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-stone-900/95 backdrop-blur-xl border-b border-stone-800 px-5 py-6 space-y-4">
            <div className="flex flex-col space-y-3 text-base font-medium text-stone-200">
              <button
                onClick={() => scrollToSection('recursos')}
                className="text-left py-2 hover:text-orange-400 border-b border-stone-800/60"
              >
                Recursos
              </button>
              <button
                onClick={() => scrollToSection('vantagens')}
                className="text-left py-2 hover:text-orange-400 border-b border-stone-800/60"
              >
                Vantagens
              </button>
              <button
                onClick={() => scrollToSection('demonstracao')}
                className="text-left py-2 hover:text-orange-400 border-b border-stone-800/60"
              >
                Demonstração
              </button>
              <button
                onClick={() => scrollToSection('como-funciona')}
                className="text-left py-2 hover:text-orange-400 border-b border-stone-800/60"
              >
                Como Funciona
              </button>
              <button
                onClick={() => scrollToSection('planos')}
                className="text-left py-2 hover:text-orange-400 border-b border-stone-800/60"
              >
                Planos
              </button>
              <button
                onClick={() => scrollToSection('faq')}
                className="text-left py-2 hover:text-orange-400 border-b border-stone-800/60"
              >
                Perguntas Frequentes
              </button>
            </div>

            <div className="pt-3 flex flex-col gap-3">
              <a
                href={defaultTrialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-center shadow-lg shadow-orange-500/20"
              >
                <MessageCircle className="w-5 h-5 fill-white/20" />
                <span>Testar 7 Dias Grátis no WhatsApp</span>
              </a>

              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  onGoToLogin();
                }}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold border border-stone-700"
              >
                <LogIn className="w-4 h-4 text-orange-400" />
                <span>Acessar Minha Conta (Login)</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 sm:pt-20 sm:pb-28">
        {/* Ambient Gradient Background Glow */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[450px] bg-gradient-to-tr from-orange-600/20 via-amber-500/10 to-transparent rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-12 left-10 w-72 h-72 bg-orange-600/10 rounded-full blur-2xl pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-stone-900 border border-stone-700/80 text-orange-400 text-xs sm:text-sm font-semibold mb-6 shadow-sm">
            <span className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
            <span>0% de comissões por pedido • Livre dos marketplaces</span>
          </div>

          {/* Main Title */}
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-tight max-w-5xl mx-auto">
            O Cardápio Digital e Gestão de Pedidos que{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-amber-400 to-orange-500">
              multiplica o lucro
            </span>{' '}
            do seu restaurante.
          </h1>

          {/* Subtitle */}
          <p className="mt-6 text-base sm:text-xl text-stone-300 max-w-3xl mx-auto leading-relaxed">
            Tenha seu próprio cardápio interativo, receba pedidos direto no WhatsApp, organize a cozinha com painel
            Kanban em tempo real e nunca mais perca até 27% de comissão para aplicativos terceiros.
          </p>

          {/* CTAs */}
          <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4 max-w-md sm:max-w-none mx-auto">
            <a
              href={defaultTrialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-8 py-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-base sm:text-lg shadow-xl shadow-orange-500/30 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <MessageCircle className="w-5 h-5 fill-white/20" />
              <span>Testar 7 Dias Grátis</span>
              <ChevronRight className="w-4 h-4" />
            </a>

            <button
              onClick={onGoToLogin}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-stone-700 text-stone-200 font-bold text-base transition-all hover:border-stone-500 cursor-pointer"
            >
              <LogIn className="w-5 h-5 text-orange-400" />
              <span>Já sou cliente / Entrar</span>
            </button>
          </div>

          <p className="mt-3.5 text-xs text-stone-400 flex items-center justify-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Sem necessidade de cartão • Ativação rápida no WhatsApp • Suporte dedicado</span>
          </p>

          {/* Quick Stats Grid */}
          <div className="mt-16 grid grid-cols-2 md:grid-cols-4 gap-4 max-w-5xl mx-auto">
            <div className="p-4 sm:p-5 rounded-2xl bg-stone-900/70 border border-stone-800/80 backdrop-blur-xs">
              <div className="text-2xl sm:text-3xl font-extrabold text-orange-400">0%</div>
              <div className="text-xs sm:text-sm text-stone-300 font-medium mt-1">Comissão por pedido</div>
              <div className="text-[11px] text-stone-500 mt-0.5">100% do lucro é seu</div>
            </div>
            <div className="p-4 sm:p-5 rounded-2xl bg-stone-900/70 border border-stone-800/80 backdrop-blur-xs">
              <div className="text-2xl sm:text-3xl font-extrabold text-white">+35%</div>
              <div className="text-xs sm:text-sm text-stone-300 font-medium mt-1">Ticket Médio</div>
              <div className="text-[11px] text-stone-500 mt-0.5">Com adicionais inteligentes</div>
            </div>
            <div className="p-4 sm:p-5 rounded-2xl bg-stone-900/70 border border-stone-800/80 backdrop-blur-xs">
              <div className="text-2xl sm:text-3xl font-extrabold text-amber-400">7 Dias</div>
              <div className="text-xs sm:text-sm text-stone-300 font-medium mt-1">Teste Totalmente Grátis</div>
              <div className="text-[11px] text-stone-500 mt-0.5">Conheça sem compromisso</div>
            </div>
            <div className="p-4 sm:p-5 rounded-2xl bg-stone-900/70 border border-stone-800/80 backdrop-blur-xs">
              <div className="text-2xl sm:text-3xl font-extrabold text-emerald-400">Instantâneo</div>
              <div className="text-xs sm:text-sm text-stone-300 font-medium mt-1">Recebimento Direto</div>
              <div className="text-[11px] text-stone-500 mt-0.5">Pix ou pagamento na entrega</div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Showcase Preview Section */}
      <section id="demonstracao" className="py-16 sm:py-24 bg-stone-900/60 border-y border-stone-800/80 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-400 bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/20">
              Experiência Completa
            </span>
            <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold text-white">
              Veja o MenuJunior em Ação
            </h2>
            <p className="mt-3 text-stone-400 text-sm sm:text-base">
              Do cardápio interativo que encanta o cliente até o painel ágil que organiza sua cozinha e motoboys.
            </p>

            {/* Toggle tabs */}
            <div className="mt-7 inline-flex p-1.5 rounded-2xl bg-stone-950 border border-stone-800">
              <button
                onClick={() => setActivePreviewTab('cardapio')}
                className={`px-4 sm:px-6 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  activePreviewTab === 'cardapio'
                    ? 'bg-orange-500 text-white shadow-md'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4" />
                  Cardápio do Cliente
                </span>
              </button>
              <button
                onClick={() => setActivePreviewTab('kds')}
                className={`px-4 sm:px-6 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  activePreviewTab === 'kds'
                    ? 'bg-orange-500 text-white shadow-md'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Laptop className="w-4 h-4" />
                  Painel da Cozinha (KDS)
                </span>
              </button>
              <button
                onClick={() => setActivePreviewTab('whatsapp')}
                className={`px-4 sm:px-6 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  activePreviewTab === 'whatsapp'
                    ? 'bg-orange-500 text-white shadow-md'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Printer className="w-4 h-4" />
                  Cupom & WhatsApp
                </span>
              </button>
            </div>
          </div>

          {/* Interactive Preview Container */}
          <div className="max-w-5xl mx-auto rounded-3xl bg-stone-950 border border-stone-800 p-4 sm:p-8 shadow-2xl relative overflow-hidden">
            {activePreviewTab === 'cardapio' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                {/* Mobile Preview Frame */}
                <div className="md:col-span-5 flex justify-center">
                  <div className="w-[300px] h-[580px] bg-stone-900 rounded-[40px] border-4 border-stone-700 shadow-2xl overflow-hidden flex flex-col relative">
                    {/* Notch & Status */}
                    <div className="bg-stone-950 px-6 py-2.5 flex items-center justify-between text-[11px] text-stone-400 border-b border-stone-800">
                      <span>19:42</span>
                      <div className="w-16 h-3 bg-stone-800 rounded-full" />
                      <span>5G 98%</span>
                    </div>

                    {/* App Header */}
                    <div className="bg-orange-600 p-4 text-white">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center font-bold text-sm">
                          🍔
                        </div>
                        <div>
                          <div className="text-sm font-extrabold leading-tight">Burger Prime & Co.</div>
                          <div className="text-[10px] text-orange-100 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            Aberto agora • 30-45 min
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Products List simulated */}
                    <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-stone-900/95 text-stone-200">
                      <div className="p-2.5 rounded-xl bg-stone-800/80 border border-stone-700/60 flex gap-2.5">
                        <div className="w-16 h-16 rounded-lg bg-orange-950/60 flex items-center justify-center text-2xl flex-shrink-0">
                          🍔
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-bold text-white truncate">Grand Bacon Cheddar</h4>
                          <p className="text-[10px] text-stone-400 line-clamp-2">Pão brioche, 180g blend angus, dobro de bacon crocante e cheddar cremoso.</p>
                          <div className="mt-1 flex items-center justify-between">
                            <span className="text-xs font-extrabold text-orange-400">R$ 38,90</span>
                            <span className="text-[10px] bg-orange-500 text-white px-2 py-0.5 rounded-md font-bold">+ Adicionar</span>
                          </div>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-stone-800/80 border border-stone-700/60 flex gap-2.5">
                        <div className="w-16 h-16 rounded-lg bg-amber-950/60 flex items-center justify-center text-2xl flex-shrink-0">
                          🍟
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-bold text-white truncate">Batata Rústica com Páprica</h4>
                          <p className="text-[10px] text-stone-400 line-clamp-2">Porção individual com maionese da casa verde artesanal.</p>
                          <div className="mt-1 flex items-center justify-between">
                            <span className="text-xs font-extrabold text-orange-400">R$ 18,00</span>
                            <span className="text-[10px] bg-orange-500 text-white px-2 py-0.5 rounded-md font-bold">+ Adicionar</span>
                          </div>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-stone-800/80 border border-stone-700/60 flex gap-2.5">
                        <div className="w-16 h-16 rounded-lg bg-red-950/60 flex items-center justify-center text-2xl flex-shrink-0">
                          🥤
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-bold text-white truncate">Coca-Cola Lata 350ml</h4>
                          <p className="text-[10px] text-stone-400">Gelada com opção de limão e gelo.</p>
                          <div className="mt-1 flex items-center justify-between">
                            <span className="text-xs font-extrabold text-orange-400">R$ 6,50</span>
                            <span className="text-[10px] bg-orange-500 text-white px-2 py-0.5 rounded-md font-bold">+ Adicionar</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Checkout Bar */}
                    <div className="p-3 bg-stone-950 border-t border-stone-800">
                      <div className="p-2 rounded-xl bg-emerald-600 text-white flex items-center justify-between font-bold text-xs shadow-lg">
                        <span>Ver Sacola (2 itens)</span>
                        <span>R$ 56,90</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Description */}
                <div className="md:col-span-7 space-y-4">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/10 text-orange-400 text-xs font-bold">
                    <Smartphone className="w-3.5 h-3.5" /> Cardápio Próprio e Responsivo
                  </div>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
                    Sem aplicativos pesados: Seu cliente clica e pede em segundos.
                  </h3>
                  <p className="text-stone-300 text-sm sm:text-base leading-relaxed">
                    Compatível com qualquer celular (Android e iOS). O cliente escaneia o QR Code na mesa ou acessa o link
                    no Instagram e já tem acesso ao cardápio completo com fotos, combos, adicionais e cálculo de frete.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                      <span className="text-xs sm:text-sm text-stone-300">Grupos de adicionais obrigatórios e opcionais</span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                      <span className="text-xs sm:text-sm text-stone-300">Fotos em alta resolução com zoom</span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                      <span className="text-xs sm:text-sm text-stone-300">Programa de pontos por fidelidade integrado</span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                      <span className="text-xs sm:text-sm text-stone-300">Validação e aplicação de cupons promocionais</span>
                    </div>
                  </div>

                  <div className="pt-4">
                    <a
                      href={defaultTrialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm shadow-lg shadow-orange-500/25 transition-all"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Quero meu cardápio grátis por 7 dias</span>
                    </a>
                  </div>
                </div>
              </div>
            )}

            {activePreviewTab === 'kds' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-800">
                  <div>
                    <h3 className="text-lg font-bold text-white flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                      Painel Operacional em Tempo Real (Kanban KDS)
                    </h3>
                    <p className="text-xs text-stone-400">
                      Campainha sonora alta avisa novos pedidos. Arraste ou avance com 1 clique.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-orange-500/10 text-orange-400 text-xs font-bold border border-orange-500/20">
                      Alerta Sonoro Ativo 🔔
                    </span>
                  </div>
                </div>

                {/* Simulated Kanban Columns */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Novos */}
                  <div className="rounded-2xl bg-stone-900 border border-orange-500/40 p-3.5 space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold text-orange-400 pb-2 border-b border-stone-800">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-orange-500" />
                        NOVO PEDIDO (1)
                      </span>
                      <span className="text-[10px] bg-orange-500/20 px-1.5 py-0.5 rounded text-orange-300">Chegou agora</span>
                    </div>

                    <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-2">
                      <div className="flex justify-between items-start text-xs">
                        <span className="font-bold text-white">#1042 • Carlos Eduardo</span>
                        <span className="font-extrabold text-orange-400">R$ 68,00</span>
                      </div>
                      <div className="text-[11px] text-stone-300 space-y-0.5">
                        <div>1x X-Bacon Artesanal + Queijo Extra</div>
                        <div>1x Batata Rústica Grande</div>
                        <div>1x Coca-Cola Zero</div>
                      </div>
                      <div className="pt-2 flex gap-2">
                        <button className="flex-1 py-1.5 bg-orange-500 text-white rounded-lg text-xs font-bold hover:bg-orange-600 transition-colors">
                          Aceitar Pedido
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Preparo */}
                  <div className="rounded-2xl bg-stone-900 border border-amber-500/40 p-3.5 space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold text-amber-400 pb-2 border-b border-stone-800">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        EM PREPARO (1)
                      </span>
                      <span className="text-[10px] text-stone-400">12 min atrás</span>
                    </div>

                    <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-2">
                      <div className="flex justify-between items-start text-xs">
                        <span className="font-bold text-white">#1041 • Mariana Silva</span>
                        <span className="font-extrabold text-stone-200">R$ 94,50</span>
                      </div>
                      <div className="text-[11px] text-stone-300 space-y-0.5">
                        <div>2x Smash Salada Duplo</div>
                        <div>1x Porção de Nuggets (10 un)</div>
                      </div>
                      <div className="pt-2 flex gap-2">
                        <button className="flex-1 py-1.5 bg-amber-500 text-stone-950 rounded-lg text-xs font-bold hover:bg-amber-400 transition-colors">
                          Marcar como Pronto
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Pronto / Rota */}
                  <div className="rounded-2xl bg-stone-900 border border-emerald-500/40 p-3.5 space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold text-emerald-400 pb-2 border-b border-stone-800">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        PRONTO / ENTREGA (1)
                      </span>
                      <span className="text-[10px] text-stone-400">Motoboy a caminho</span>
                    </div>

                    <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-2">
                      <div className="flex justify-between items-start text-xs">
                        <span className="font-bold text-white">#1039 • Rafael Costa</span>
                        <span className="font-extrabold text-emerald-400">R$ 49,90</span>
                      </div>
                      <div className="text-[11px] text-stone-300">
                        <div>1x Pizza Calabresa Especial (Média)</div>
                      </div>
                      <div className="pt-2 flex gap-2">
                        <button className="flex-1 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-500 transition-colors">
                          Finalizar Pedido
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activePreviewTab === 'whatsapp' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                {/* Simulated Thermal Ticket */}
                <div className="bg-amber-50 text-stone-900 p-5 rounded-2xl shadow-xl font-mono text-xs max-w-sm mx-auto border-2 border-dashed border-stone-400 space-y-2">
                  <div className="text-center font-bold text-sm border-b border-stone-400 pb-2">
                    <div>BURGER PRIME & CO.</div>
                    <div className="text-[10px] font-normal text-stone-600">PEDIDO #1042 • DELIVERY</div>
                  </div>
                  <div className="text-[11px] space-y-1">
                    <div>CLIENTE: Carlos Eduardo</div>
                    <div>WHATSAPP: (34) 99816-XXXX</div>
                    <div>ENDEREÇO: Av. Afonso Pena, 1250 - Centro</div>
                  </div>
                  <div className="border-t border-b border-stone-400 py-1.5 space-y-1">
                    <div className="flex justify-between font-bold">
                      <span>1x X-BACON ARTESANAL</span>
                      <span>R$ 38,90</span>
                    </div>
                    <div className="pl-3 text-[10px] text-stone-700">
                      + Queijo Cheddar Extra (R$ 5,00)<br />
                      + Ponto: Ao ponto
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>1x BATATA RÚSTICA</span>
                      <span>R$ 18,00</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>1x COCA-COLA ZERO</span>
                      <span>R$ 6,50</span>
                    </div>
                  </div>
                  <div className="text-right space-y-0.5 pt-1">
                    <div>Subtotal: R$ 68,40</div>
                    <div>Taxa de Entrega: R$ 5,00</div>
                    <div className="text-sm font-extrabold text-stone-950">TOTAL: R$ 73,40</div>
                    <div className="text-[10px] text-stone-600 font-sans">FORMA: Pix no recebimento</div>
                  </div>
                </div>

                {/* WhatsApp simulated message */}
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 text-xs font-bold">
                    <MessageCircle className="w-3.5 h-3.5" /> Comunicação Automatizada
                  </div>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
                    Impressão Térmica com 1 Clique e Cliente Avisado no WhatsApp
                  </h3>
                  <p className="text-stone-300 text-sm sm:text-base leading-relaxed">
                    Chega de digitar mensagens manualmente. Quando o pedido entra em preparo ou sai com o motoboy,
                    você pode notificar o cliente diretamente pelo WhatsApp com apenas um toque.
                  </p>

                  <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-200 text-xs sm:text-sm space-y-2">
                    <div className="font-bold flex items-center gap-2 text-emerald-300">
                      <span>💬 Mensagem no WhatsApp do Cliente:</span>
                    </div>
                    <p className="text-stone-300 italic">
                      "Olá Carlos! Seu pedido #1042 no Burger Prime acabou de sair para entrega com nosso motoboy.
                      Tempo estimado: 15-20 minutos. Bom apetite!"
                    </p>
                  </div>

                  <div className="pt-2">
                    <a
                      href={defaultTrialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm shadow-lg shadow-orange-500/25"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Testar no meu restaurante agora</span>
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Comparison: Marketplaces vs MenuJunior */}
      <section id="vantagens" className="py-20 bg-stone-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-400 bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/20">
              Economia Real
            </span>
            <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold text-white">
              Por que donos de restaurantes escolhem o MenuJunior?
            </h2>
            <p className="mt-3 text-stone-400 text-sm sm:text-base">
              Veja a diferença entre depender exclusivamente de aplicativos que cobram porcentagens altas e ter seu canal próprio.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto">
            {/* Outros Aplicativos */}
            <div className="p-6 sm:p-8 rounded-3xl bg-red-950/20 border border-red-900/40 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-red-400">Marketplaces Tradicionais</h3>
                <span className="px-3 py-1 rounded-full bg-red-900/40 text-red-300 text-xs font-bold">
                  Comissões Abusivas
                </span>
              </div>
              <ul className="space-y-3.5 text-xs sm:text-sm text-stone-300">
                <li className="flex items-start gap-3">
                  <span className="w-5 h-5 rounded-full bg-red-900/50 text-red-400 flex items-center justify-center font-bold text-xs flex-shrink-0 mt-0.5">✕</span>
                  <span>Cobram de <strong>12% até 27%</strong> de comissão sobre todo o seu faturamento.</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-5 h-5 rounded-full bg-red-900/50 text-red-400 flex items-center justify-center font-bold text-xs flex-shrink-0 mt-0.5">✕</span>
                  <span>Repasse financeiro demorado (muitas vezes você espera até 30 dias para receber).</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-5 h-5 rounded-full bg-red-900/50 text-red-400 flex items-center justify-center font-bold text-xs flex-shrink-0 mt-0.5">✕</span>
                  <span>O cliente não é seu: Você não tem o WhatsApp nem o histórico para fazer pós-venda.</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-5 h-5 rounded-full bg-red-900/50 text-red-400 flex items-center justify-center font-bold text-xs flex-shrink-0 mt-0.5">✕</span>
                  <span>Seus concorrentes são mostrados lado a lado com promoções predatórias.</span>
                </li>
              </ul>
            </div>

            {/* MenuJunior */}
            <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-stone-900 to-orange-950/40 border-2 border-orange-500/60 shadow-xl shadow-orange-500/10 space-y-5 relative">
              <div className="absolute -top-3.5 right-6 bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs font-bold px-3.5 py-1 rounded-full shadow-md">
                RECOMENDADO
              </div>
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-white flex items-center gap-2">
                  <span>MenuJunior</span>
                  <Sparkles className="w-4 h-4 text-orange-400" />
                </h3>
                <span className="px-3 py-1 rounded-full bg-orange-500/20 text-orange-300 text-xs font-bold border border-orange-500/30">
                  0% Comissão
                </span>
              </div>
              <ul className="space-y-3.5 text-xs sm:text-sm text-stone-200">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span><strong>0% de comissão</strong>: Todo o valor da venda vai direto para sua conta bancária.</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>Recebimento instantâneo via Pix ou no ato da entrega, sem esperar 30 dias.</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span><strong>Base de clientes 100% sua</strong>: Tenha o contato de WhatsApp de quem compra com você.</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>Fidelize seus clientes com seu próprio programa de pontos e cupons de retorno.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Grid of Main Features */}
      <section id="recursos" className="py-20 bg-stone-900/40 border-t border-stone-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-400 bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/20">
              Funcionalidades
            </span>
            <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold text-white">
              Tudo o que seu restaurante precisa em um único lugar
            </h2>
            <p className="mt-3 text-stone-400 text-sm sm:text-base">
              Desenvolvido com base no fluxo real de quem atende delivery e salão todos os dias.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Feature 1 */}
            <div className="p-6 rounded-2xl bg-stone-900 border border-stone-800/80 hover:border-orange-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <Smartphone className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Cardápio Digital Responsivo</h3>
              <p className="text-stone-400 text-xs sm:text-sm leading-relaxed">
                Fotos atraentes, descrições detalhadas, complementos obrigatórios, adicionais e observações. Funciona
                perfeitamente em qualquer dispositivo.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="p-6 rounded-2xl bg-stone-900 border border-stone-800/80 hover:border-orange-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <Layers className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Gestão Kanban (KDS Cozinha)</h3>
              <p className="text-stone-400 text-xs sm:text-sm leading-relaxed">
                Organize os pedidos em colunas com alarme sonoro alto a cada novo pedido. Saiba exatamente o que
                está sendo preparado e o que está pronto para envio.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="p-6 rounded-2xl bg-stone-900 border border-stone-800/80 hover:border-orange-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <Printer className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Impressão Térmica Automática</h3>
              <p className="text-stone-400 text-xs sm:text-sm leading-relaxed">
                Suporte nativo para bobinas de 80mm e 58mm. Imprima comandas de produção para a cozinha e via de entrega
                para o motoboy em instantes.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="p-6 rounded-2xl bg-stone-900 border border-stone-800/80 hover:border-orange-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <Award className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Programa de Fidelidade</h3>
              <p className="text-stone-400 text-xs sm:text-sm leading-relaxed">
                Transforme clientes casuais em clientes fiéis. O sistema acumula pontos por pedido e faz estorno
                automático caso haja cancelamento.
              </p>
            </div>

            {/* Feature 5 */}
            <div className="p-6 rounded-2xl bg-stone-900 border border-stone-800/80 hover:border-orange-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <Percent className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Cupons de Desconto</h3>
              <p className="text-stone-400 text-xs sm:text-sm leading-relaxed">
                Crie campanhas com cupons percentuais ou em reais, definindo valor mínimo de pedido, validade e limite
                de utilizações.
              </p>
            </div>

            {/* Feature 6 */}
            <div className="p-6 rounded-2xl bg-stone-900 border border-stone-800/80 hover:border-orange-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <Clock className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Horários & Status Automáticos</h3>
              <p className="text-stone-400 text-xs sm:text-sm leading-relaxed">
                Sua loja abre e fecha automaticamente de acordo com os horários que você definir para cada dia da
                semana, com aviso claro ao cliente.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How it Works (3 Steps) */}
      <section id="como-funciona" className="py-20 bg-stone-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-400 bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/20">
              Passo a Passo
            </span>
            <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold text-white">
              Como funciona em 3 passos simples
            </h2>
            <p className="mt-3 text-stone-400 text-sm sm:text-base">
              Você não precisa ser técnico. Colocamos sua operação rodando hoje mesmo.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
            <div className="p-8 rounded-3xl bg-stone-900/60 border border-stone-800 relative">
              <div className="w-10 h-10 rounded-full bg-orange-500 text-white font-extrabold flex items-center justify-center mb-6 text-base shadow-lg shadow-orange-500/30">
                1
              </div>
              <h3 className="text-xl font-bold text-white mb-3">Ative seu Teste no WhatsApp</h3>
              <p className="text-stone-400 text-sm leading-relaxed">
                Clique no botão de teste grátis por 7 dias. Nossa equipe cria seu acesso e libera o painel administrativo imediatamente.
              </p>
            </div>

            <div className="p-8 rounded-3xl bg-stone-900/60 border border-stone-800 relative">
              <div className="w-10 h-10 rounded-full bg-orange-500 text-white font-extrabold flex items-center justify-center mb-6 text-base shadow-lg shadow-orange-500/30">
                2
              </div>
              <h3 className="text-xl font-bold text-white mb-3">Monte seu Cardápio</h3>
              <p className="text-stone-400 text-sm leading-relaxed">
                Cadastre seus lanches, pizzas, bebidas e adicionais. Se preferir, nós ajudamos a importar e organizar seus produtos.
              </p>
            </div>

            <div className="p-8 rounded-3xl bg-stone-900/60 border border-stone-800 relative">
              <div className="w-10 h-10 rounded-full bg-orange-500 text-white font-extrabold flex items-center justify-center mb-6 text-base shadow-lg shadow-orange-500/30">
                3
              </div>
              <h3 className="text-xl font-bold text-white mb-3">Comece a Vender Sem Taxas</h3>
              <p className="text-stone-400 text-sm leading-relaxed">
                Compartilhe seu link exclusivo na bio do Instagram e WhatsApp. Receba os pedidos organizados e fature 100% livre de comissão.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing / Planos */}
      <section id="planos" className="py-20 bg-stone-900/50 border-t border-stone-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-400 bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/20">
              Planos & Assinaturas
            </span>
            <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold text-white">
              Planos acessíveis e transparentes
            </h2>
            <p className="mt-3 text-stone-400 text-sm sm:text-base">
              Todos os planos contam com <strong>7 dias de teste grátis</strong> para você comprovar os resultados na prática.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto">
            {/* Mensal */}
            <div className="p-8 rounded-3xl bg-stone-900 border border-stone-800 flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-stone-400 uppercase tracking-wider">Flexibilidade</span>
                <h3 className="text-2xl font-bold text-white mt-1">Plano Mensal</h3>
                <div className="mt-5 flex items-baseline gap-1">
                  <span className="text-sm font-semibold text-stone-400">R$</span>
                  <span className="text-4xl font-extrabold text-white">79,90</span>
                  <span className="text-xs text-stone-400">/mês</span>
                </div>
                <p className="text-xs text-stone-400 mt-2">Sem fidelidade, cancele quando quiser.</p>

                <div className="mt-7 space-y-3 text-xs sm:text-sm text-stone-300">
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Cardápio Digital Ilimitado</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>0% de taxa por pedido</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Painel KDS em tempo real</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Impressão térmica (80mm/58mm)</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Suporte via WhatsApp</span>
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <a
                  href={createWhatsAppUrl('Olá! Gostaria de testar 7 dias grátis no Plano Mensal do MenuJunior.')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-sm border border-stone-700 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-orange-400" />
                  <span>Testar 7 dias grátis</span>
                </a>
              </div>
            </div>

            {/* Anual (Destaque) */}
            <div className="p-8 rounded-3xl bg-gradient-to-b from-stone-900 via-stone-900 to-orange-950/40 border-2 border-orange-500 flex flex-col justify-between relative shadow-2xl shadow-orange-500/20">
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs font-black uppercase tracking-wider px-4 py-1 rounded-full shadow-md">
                Mais Popular • Melhor Economia
              </div>

              <div>
                <span className="text-xs font-bold text-orange-400 uppercase tracking-wider">Máxima Economia</span>
                <h3 className="text-2xl font-bold text-white mt-1">Plano Anual</h3>
                <div className="mt-5 flex items-baseline gap-1">
                  <span className="text-sm font-semibold text-stone-400">R$</span>
                  <span className="text-4xl font-extrabold text-orange-400">59,90</span>
                  <span className="text-xs text-stone-400">/mês</span>
                </div>
                <p className="text-xs text-emerald-400 mt-2 font-medium">Equivale a 2 meses grátis (economia de 25%)</p>

                <div className="mt-7 space-y-3 text-xs sm:text-sm text-stone-200">
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span><strong>Tudo do plano mensal</strong></span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Programa de Fidelidade completo</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Módulo de Cupons de Desconto</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Auxílio na montagem do cardápio</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Atendimento prioritário VIP</span>
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <a
                  href={createWhatsAppUrl('Olá! Gostaria de testar 7 dias grátis no Plano Anual do MenuJunior.')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-sm shadow-lg shadow-orange-500/30 transition-transform hover:scale-[1.02]"
                >
                  <MessageCircle className="w-4 h-4 fill-white/20" />
                  <span>Testar 7 dias grátis</span>
                </a>
              </div>
            </div>

            {/* Semestral */}
            <div className="p-8 rounded-3xl bg-stone-900 border border-stone-800 flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-stone-400 uppercase tracking-wider">Custo-Benefício</span>
                <h3 className="text-2xl font-bold text-white mt-1">Plano Semestral</h3>
                <div className="mt-5 flex items-baseline gap-1">
                  <span className="text-sm font-semibold text-stone-400">R$</span>
                  <span className="text-4xl font-extrabold text-white">69,90</span>
                  <span className="text-xs text-stone-400">/mês</span>
                </div>
                <p className="text-xs text-stone-400 mt-2">Pagamento a cada 6 meses com desconto.</p>

                <div className="mt-7 space-y-3 text-xs sm:text-sm text-stone-300">
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Cardápio Digital Ilimitado</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>0% de taxa por pedido</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Painel KDS em tempo real</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Impressão térmica e cupons</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Suporte via WhatsApp</span>
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <a
                  href={createWhatsAppUrl('Olá! Gostaria de testar 7 dias grátis no Plano Semestral do MenuJunior.')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-sm border border-stone-700 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-orange-400" />
                  <span>Testar 7 dias grátis</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Social Proof / Depoimentos */}
      <section className="py-20 bg-stone-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-400 bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/20">
              Depoimentos
            </span>
            <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold text-white">
              O que dizem os donos de estabelecimentos
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto">
            <div className="p-6 rounded-2xl bg-stone-900/60 border border-stone-800 space-y-4">
              <div className="flex text-amber-400 gap-1">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="w-4 h-4 fill-amber-400" />
                ))}
              </div>
              <p className="text-stone-300 text-xs sm:text-sm leading-relaxed italic">
                "Estávamos pagando quase R$ 4.000 todo mês de comissão em aplicativos. Migramos o público fiel para o
                MenuJunior e o lucro disparou logo no primeiro mês."
              </p>
              <div className="pt-2 border-t border-stone-800 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-orange-600/30 text-orange-400 font-bold flex items-center justify-center text-xs">
                  RS
                </div>
                <div>
                  <div className="text-xs font-bold text-white">Rodrigo Silva</div>
                  <div className="text-[10px] text-stone-400">Hamburgueria Garage Smash</div>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-stone-900/60 border border-stone-800 space-y-4">
              <div className="flex text-amber-400 gap-1">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="w-4 h-4 fill-amber-400" />
                ))}
              </div>
              <p className="text-stone-300 text-xs sm:text-sm leading-relaxed italic">
                "A campainha sonora na cozinha e a impressão em 1 clique ajudaram a zerar erros de pedidos na pizzaria.
                Muito fácil de mexer e o suporte no WhatsApp é rápido."
              </p>
              <div className="pt-2 border-t border-stone-800 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-orange-600/30 text-orange-400 font-bold flex items-center justify-center text-xs">
                  AF
                </div>
                <div>
                  <div className="text-xs font-bold text-white">Aline Fernandes</div>
                  <div className="text-[10px] text-stone-400">Forno & Lenha Pizzaria</div>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-stone-900/60 border border-stone-800 space-y-4">
              <div className="flex text-amber-400 gap-1">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="w-4 h-4 fill-amber-400" />
                ))}
              </div>
              <p className="text-stone-300 text-xs sm:text-sm leading-relaxed italic">
                "O teste de 7 dias me deu total segurança. Consegui cadastrar tudo, testei com os primeiros clientes e já
                valeu a pena nos primeiros 3 dias."
              </p>
              <div className="pt-2 border-t border-stone-800 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-orange-600/30 text-orange-400 font-bold flex items-center justify-center text-xs">
                  MN
                </div>
                <div>
                  <div className="text-xs font-bold text-white">Marcos Nogueira</div>
                  <div className="text-[10px] text-stone-400">Point do Pastel & Caldos</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Accordion Section */}
      <section id="faq" className="py-20 bg-stone-900/40 border-t border-stone-800/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-400 bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/20">
              Dúvidas Frequentes
            </span>
            <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold text-white">
              Tudo o que você precisa saber
            </h2>
            <p className="mt-3 text-stone-400 text-sm">
              Tem alguma dúvida que não está aqui? Chame nosso suporte no WhatsApp a qualquer momento.
            </p>
          </div>

          <div className="space-y-3.5">
            {faqs.map((faq, index) => {
              const isOpen = openFaqIndex === index;
              return (
                <div
                  key={index}
                  className="rounded-2xl bg-stone-900/80 border border-stone-800 overflow-hidden transition-colors"
                >
                  <button
                    onClick={() => toggleFaq(index)}
                    className="w-full p-5 text-left flex items-center justify-between gap-4 font-bold text-sm sm:text-base text-white hover:text-orange-400 transition-colors"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-5 h-5 text-stone-400 transition-transform duration-200 flex-shrink-0 ${
                        isOpen ? 'rotate-180 text-orange-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 pt-1 text-xs sm:text-sm text-stone-300 leading-relaxed border-t border-stone-800/60">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Call to Action Box */}
      <section className="py-20 bg-stone-950 relative overflow-hidden">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="p-8 sm:p-14 rounded-3xl bg-gradient-to-br from-stone-900 via-stone-900 to-orange-950/70 border-2 border-orange-500/50 shadow-2xl text-center relative overflow-hidden">
            <div className="absolute top-0 right-0 w-80 h-80 bg-orange-600/10 rounded-full blur-3xl pointer-events-none" />

            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-orange-500/10 border border-orange-500/20 text-orange-400 text-xs font-bold mb-5">
              <Sparkles className="w-3.5 h-3.5" /> Comece em menos de 10 minutos
            </div>

            <h2 className="text-2xl sm:text-4xl font-extrabold text-white max-w-2xl mx-auto leading-tight">
              Pronto para parar de perder dinheiro com comissões abusivas?
            </h2>

            <p className="mt-4 text-stone-300 text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
              Solicite seu teste de 7 dias grátis agora mesmo no WhatsApp e comece a vender com cardápio próprio e gestão de verdade.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
              <a
                href={defaultTrialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-8 py-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-base shadow-xl shadow-orange-500/30 transition-all hover:scale-[1.02]"
              >
                <MessageCircle className="w-5 h-5 fill-white/20" />
                <span>Quero Começar Meu Teste de 7 Dias</span>
              </a>

              <button
                onClick={onGoToLogin}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-base border border-stone-700 transition-colors cursor-pointer"
              >
                <LogIn className="w-5 h-5 text-orange-400" />
                <span>Já sou cliente (Login)</span>
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-6 text-xs text-stone-400">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Ativação sem burocracia
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Suporte humanizado
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Cancele quando quiser
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-stone-950 border-t border-stone-800/80 pt-14 pb-10 text-xs text-stone-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-10">
            {/* Col 1 */}
            <div className="space-y-3 md:col-span-1">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center text-white font-black text-sm">
                  MJ
                </div>
                <span className="text-lg font-black text-white">
                  Menu<span className="text-orange-500">Junior</span>
                </span>
              </div>
              <p className="text-stone-400 text-xs leading-relaxed">
                A solução completa de cardápio digital interativo e gestão operacional de pedidos para restaurantes,
                hamburguerias e delivery.
              </p>
            </div>

            {/* Col 2 */}
            <div>
              <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-3">Navegação</h4>
              <ul className="space-y-2">
                <li>
                  <button onClick={() => scrollToSection('recursos')} className="hover:text-orange-400 transition-colors">
                    Recursos
                  </button>
                </li>
                <li>
                  <button onClick={() => scrollToSection('vantagens')} className="hover:text-orange-400 transition-colors">
                    Vantagens
                  </button>
                </li>
                <li>
                  <button onClick={() => scrollToSection('demonstracao')} className="hover:text-orange-400 transition-colors">
                    Demonstração
                  </button>
                </li>
                <li>
                  <button onClick={() => scrollToSection('planos')} className="hover:text-orange-400 transition-colors">
                    Planos e Preços
                  </button>
                </li>
              </ul>
            </div>

            {/* Col 3 */}
            <div>
              <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-3">Atendimento</h4>
              <ul className="space-y-2">
                <li>
                  <a
                    href={defaultTrialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-orange-400 transition-colors flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                    <span>WhatsApp Comercial</span>
                  </a>
                </li>
                <li className="text-stone-400">
                  Telefone / WhatsApp: (34) 99816-2286
                </li>
                <li className="text-stone-500">
                  Horário de atendimento: Seg a Sáb das 09h às 23h
                </li>
              </ul>
            </div>

            {/* Col 4 */}
            <div>
              <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-3">Área do Cliente</h4>
              <p className="text-stone-400 text-xs mb-3">
                Já possui uma assinatura ativa do MenuJunior? Acesse o painel da sua loja.
              </p>
              <button
                onClick={onGoToLogin}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-200 border border-stone-700 text-xs font-bold transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-orange-400" />
                <span>Entrar no Painel</span>
              </button>
            </div>
          </div>

          <div className="pt-8 border-t border-stone-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-stone-500">
            <div>
              © {new Date().getFullYear()} MenuJunior. Todos os direitos reservados.
            </div>
            <div className="flex items-center gap-4">
              <span>0% de comissão</span>
              <span>•</span>
              <span>100% em Nuvem</span>
              <span>•</span>
              <button onClick={onGoToLogin} className="hover:text-orange-400 transition-colors">
                Login do Operador
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Action Button */}
      <a
        href={defaultTrialUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 px-4 py-3 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs sm:text-sm shadow-2xl shadow-emerald-500/40 transition-all hover:scale-105 active:scale-95 group"
        aria-label="Falar no WhatsApp"
      >
        <span className="relative flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
          <span className="relative inline-flex rounded-full h-3 w-3 bg-white" />
        </span>
        <MessageCircle className="w-5 h-5 fill-white/20" />
        <span className="hidden sm:inline">Testar 7 dias grátis</span>
      </a>
    </div>
  );
};
