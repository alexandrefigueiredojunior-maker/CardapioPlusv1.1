import React, { useState, useEffect, useRef } from 'react';
import {
  Store,
  Save,
  Check,
  AlertCircle,
  Loader2,
  MapPin,
  Phone,
  Compass,
  RefreshCw,
  Search,
  CheckCircle2,
} from 'lucide-react';
import { Restaurante } from '../../types';
import { updateRestauranteDetails, checkSlugAvailability } from '../../lib/supabase';
import { useRestaurant } from '../../context/RestaurantContext';
import { ImageUpload } from '../common/ImageUpload';
import {
  fetchAddressFromCep,
  geocodeAddressDetailed,
  GeocodeDetailedResult,
} from '../../utils/distance';
import { formatPhoneNumber } from '../../lib/phoneValidation';

interface InformacoesLojaTabProps {
  restaurante: Restaurante | null;
  isLoading: boolean;
  onRefresh: () => void;
}



// Mapa interativo para definir o ponto exato do estabelecimento (Leaflet + OpenStreetMap)
const LocationMapPicker: React.FC<{
  latitude: number | null;
  longitude: number | null;
  addressQuery: string;
  onSelect: (lat: number, lng: number) => void;
}> = ({ latitude, longitude, addressQuery, onSelect }) => {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const markerInstance = useRef<any>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    let cancelled = false;
    const loadLeaflet = async () => {
      if (!(window as any).L) {
        if (!document.querySelector('link[data-leaflet-css]')) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
          link.dataset.leafletCss = 'true';
          document.head.appendChild(link);
        }
        await new Promise<void>((resolve, reject) => {
          const existing = document.querySelector('script[data-leaflet-js]') as HTMLScriptElement | null;
          if ((window as any).L) return resolve();
          if (existing) {
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error('Falha ao carregar mapa')), { once: true });
            return;
          }
          const script = document.createElement('script');
          script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
          script.async = true;
          script.dataset.leafletJs = 'true';
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Falha ao carregar mapa'));
          document.head.appendChild(script);
        });
      }
      if (cancelled || !mapElement.current) return;
      const L = (window as any).L;
      let start: [number, number] = latitude != null && longitude != null
        ? [latitude, longitude]
        : [-18.9743, -49.4621]; // centro aproximado de Ituiutaba, caso o endereço não seja encontrado
      let zoom = latitude != null && longitude != null ? 18 : 13;

      // Se não houver coordenadas salvas, tenta centralizar na rua/CEP (sem usar o número como garantia).
      if ((latitude == null || longitude == null) && addressQuery.trim()) {
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&countrycodes=br&limit=1&q=${encodeURIComponent(addressQuery)}`,
            { headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' } }
          );
          const results = await response.json();
          if (Array.isArray(results) && results[0] && !cancelled) {
            start = [Number(results[0].lat), Number(results[0].lon)];
            zoom = 17;
          }
        } catch (e) { console.warn('[LocationMapPicker] Não foi possível centralizar pelo endereço:', e); }
      }
      if (cancelled || !mapElement.current) return;
      const map = L.map(mapElement.current, { scrollWheelZoom: true }).setView(start, zoom);
      mapInstance.current = map;
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors', maxZoom: 19,
      }).addTo(map);
      const marker = L.marker(start, { draggable: true }).addTo(map);
      markerInstance.current = marker;
      const update = (point: any) => onSelectRef.current(Number(point.lat), Number(point.lng));
      marker.on('dragend', () => update(marker.getLatLng()));
      map.on('click', (event: any) => {
        marker.setLatLng(event.latlng);
        update(event.latlng);
      });
      setTimeout(() => map.invalidateSize(), 150);
    };
    loadLeaflet().catch((error) => console.error('[LocationMapPicker] Erro ao carregar mapa:', error));
    return () => {
      cancelled = true;
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
        markerInstance.current = null;
      }
    };
  // Mantém o marcador sincronizado quando as coordenadas vêm de uma busca ou de dados salvos.
  useEffect(() => {
    if (markerInstance.current && latitude != null && longitude != null) {
      markerInstance.current.setLatLng([latitude, longitude]);
    }
  }, [latitude, longitude]);

  // Remonta quando o endereço muda; mudanças nas coordenadas durante arraste não recriam o mapa.
  }, [addressQuery]);

  return <div className="space-y-2">
    <div ref={mapElement} className="w-full h-[320px] sm:h-[400px] rounded-xl border border-stone-300 overflow-hidden z-0" />
    <p className="text-xs text-stone-600">Arraste o marcador 📍 até a entrada do estabelecimento ou clique diretamente no mapa para posicioná-lo.</p>
    {latitude != null && longitude != null && <p className="text-[11px] font-mono text-stone-600">Ponto selecionado: {latitude.toFixed(6)}, {longitude.toFixed(6)}</p>}
  </div>;
};

export const InformacoesLojaTab: React.FC<InformacoesLojaTabProps> = ({
  restaurante,
  isLoading,
  onRefresh,
}) => {
  const { updateRestaurante } = useRestaurant();
  const [nome, setNome] = useState('');
  const [slug, setSlug] = useState('');
  const [telefone, setTelefone] = useState('');
  const [descricao, setDescricao] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');

  // Endereço
  const [endereco, setEndereco] = useState('');
  const [numero, setNumero] = useState('');
  const [bairro, setBairro] = useState('');
  const [cidade, setCidade] = useState('');
  const [estado, setEstado] = useState('SP');
  const [cep, setCep] = useState('');

  // Coordenadas e Geocodificação
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [isSearchingCep, setIsSearchingCep] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [geocodeInfo, setGeocodeInfo] = useState<{
    status: 'idle' | 'success' | 'warning' | 'error';
    precision?: string;
    displayName?: string;
    message?: string;
  }>({ status: 'idle' });

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [slugStatus, setSlugStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');

  const numeroInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (restaurante) {
      setNome(restaurante.nome || '');
      setSlug(restaurante.slug || '');
      setTelefone(restaurante.telefone || '');
      setDescricao(restaurante.descricao || '');
      setLogoUrl(restaurante.logo_url || '');
      setBannerUrl(restaurante.banner_url || '');
      setEndereco(restaurante.endereco || '');
      setNumero(restaurante.numero || '');
      setBairro(restaurante.bairro || '');
      setCidade(restaurante.cidade || '');
      setEstado(restaurante.estado || 'SP');
      setCep(restaurante.cep || '');

      const lat = restaurante.latitude !== null && restaurante.latitude !== undefined ? Number(restaurante.latitude) : null;
      const lng = restaurante.longitude !== null && restaurante.longitude !== undefined ? Number(restaurante.longitude) : null;
      setLatitude(lat);
      setLongitude(lng);

      if (lat && lng) {
        setGeocodeInfo({
          status: 'success',
          precision: 'exact',
          displayName: `Latitude: ${lat.toFixed(5)}, Longitude: ${lng.toFixed(5)}`,
          message: 'Ponto de origem cadastrado no sistema.',
        });
      } else {
        setGeocodeInfo({
          status: 'idle',
          message: 'Preencha o CEP e endereço para obter as coordenadas do estabelecimento.',
        });
      }
    }
  }, [restaurante]);

  const handleSlugChange = async (val: string) => {
    const formatted = val
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-');
    setSlug(formatted);

    if (!formatted.trim() || formatted === restaurante?.slug) {
      setSlugStatus('idle');
      return;
    }

    setSlugStatus('checking');
    try {
      const isAvailable = await checkSlugAvailability(formatted, restaurante?.id || '');
      setSlugStatus(isAvailable ? 'available' : 'taken');
    } catch {
      setSlugStatus('idle');
    }
  };

  /**
   * Recalcula coordenadas exatas a partir do endereço completo
   */
  const handleRecalculateCoordinates = async (customParams?: {
    rua?: string;
    numero?: string;
    bairro?: string;
    cidade?: string;
    estado?: string;
    cep?: string;
  }) => {
    const rRua = customParams?.rua !== undefined ? customParams.rua : endereco;
    const rNum = customParams?.numero !== undefined ? customParams.numero : numero;
    const rBairro = customParams?.bairro !== undefined ? customParams.bairro : bairro;
    const rCidade = customParams?.cidade !== undefined ? customParams.cidade : cidade;
    const rEstado = customParams?.estado !== undefined ? customParams.estado : estado;
    const rCep = customParams?.cep !== undefined ? customParams.cep : cep;

    if (!rRua.trim() && !rCidade.trim() && !rCep.trim()) {
      setErrorMsg('Informe ao menos o CEP ou a Rua e Cidade para localizar no mapa.');
      return;
    }

    setIsGeocoding(true);
    setErrorMsg(null);

    try {
      const result: GeocodeDetailedResult | null = await geocodeAddressDetailed({
        rua: rRua.trim(),
        endereco: rRua.trim(),
        numero: rNum.trim(),
        bairro: rBairro.trim(),
        cidade: rCidade.trim(),
        estado: rEstado.trim(),
        cep: rCep.trim(),
      });

      if (result && result.isPrecise && result.lat !== 0 && result.lng !== 0) {
        setLatitude(result.lat);
        setLongitude(result.lng);
        setGeocodeInfo({
          status: 'success',
          precision: result.precision,
          displayName: result.displayName,
          message: `Coordenadas localizadas com precisão: Lat ${result.lat.toFixed(5)}, Lng ${result.lng.toFixed(5)}`,
        });
        setSuccessMsg(`Ponto de origem localizado com sucesso no mapa (${result.lat.toFixed(5)}, ${result.lng.toFixed(5)}).`);
        setTimeout(() => setSuccessMsg(null), 3500);
      } else if (result && result.precision === 'failed') {
        setLatitude(null);
        setLongitude(null);
        setGeocodeInfo({
          status: 'warning',
          message: result.errorMessage || `Não foi possível encontrar a rua "${rRua}" no mapa em ${rCidade}. Verifique a grafia.`,
        });
        setErrorMsg(result.errorMessage || 'Endereço não localizado com precisão no mapa. Verifique os dados digitados.');
      } else if (result && result.precision === 'city') {
        setLatitude(null);
        setLongitude(null);
        setGeocodeInfo({
          status: 'warning',
          message: 'Apenas a cidade foi identificada. Informe a rua e o número para precisão na taxa por distância.',
        });
      } else {
        setLatitude(null);
        setLongitude(null);
        setGeocodeInfo({
          status: 'error',
          message: 'Não foi possível encontrar este endereço no mapa. Verifique o CEP, rua e cidade.',
        });
      }
    } catch (err: any) {
      console.warn('[InformacoesLojaTab] Erro na geocodificação:', err);
      setGeocodeInfo({
        status: 'error',
        message: 'Erro ao consultar serviço de mapas.',
      });
    } finally {
      setIsGeocoding(false);
    }
  };

  /**
   * Consulta de CEP automática com preenchimento de Rua, Bairro, Cidade e UF
   */
  const handleCepChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 8) val = val.substring(0, 8);
    const formattedCep = val.length > 5 ? `${val.substring(0, 5)}-${val.substring(5)}` : val;

    setCep(formattedCep);

    if (val.length === 8) {
      setIsSearchingCep(true);
      setErrorMsg(null);
      try {
        const addressData = await fetchAddressFromCep(val);
        if (addressData && !addressData.erro) {
          const newRua = addressData.logradouro || endereco;
          const newBairro = addressData.bairro || bairro;
          const newCidade = addressData.localidade || cidade;
          const newUf = addressData.uf || estado;

          setEndereco(newRua);
          setBairro(newBairro);
          setCidade(newCidade);
          setEstado(newUf);

          // Foca no campo de número se a rua foi encontrada
          if (addressData.logradouro) {
            setTimeout(() => {
              numeroInputRef.current?.focus();
            }, 100);
          }

          // Dispara busca de coordenadas com os novos dados
          handleRecalculateCoordinates({
            rua: newRua,
            numero,
            bairro: newBairro,
            cidade: newCidade,
            estado: newUf,
            cep: formattedCep,
          });
        } else {
          setErrorMsg('CEP não encontrado no ViaCEP. Por favor, preencha o logradouro e bairro manualmente.');
        }
      } catch (err) {
        console.warn('Erro ao consultar CEP:', err);
      } finally {
        setIsSearchingCep(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurante) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!nome.trim()) {
      setErrorMsg('O nome do restaurante é obrigatório.');
      return;
    }

    if (!slug.trim()) {
      setErrorMsg('O link (slug) do cardápio é obrigatório.');
      return;
    }

    if (slugStatus === 'taken') {
      setErrorMsg('Este link de cardápio já está sendo usado por outro restaurante. Escolha outro.');
      return;
    }

    setIsSaving(true);
    try {
      let latFinal = latitude;
      let lngFinal = longitude;

      if (geocodeInfo.precision === 'manual') {
        if (latFinal === null || lngFinal === null || !Number.isFinite(latFinal) || !Number.isFinite(lngFinal) || latFinal < -90 || latFinal > 90 || lngFinal < -180 || lngFinal > 180) {
          setErrorMsg('Informe latitude e longitude válidas para salvar a localização manual.');
          setIsSaving(false);
          return;
        }
      }

      // Se houver endereço preenchido e não temos coordenadas válidas, tenta geocodificar agora
      if (
        (geocodeInfo.precision !== 'manual' && (!latFinal || !lngFinal || endereco !== restaurante.endereco || cep !== restaurante.cep || numero !== restaurante.numero)) &&
        (endereco.trim() || cep.trim() || cidade.trim())
      ) {
        const geoResult = await geocodeAddressDetailed({
          rua: endereco.trim(),
          endereco: endereco.trim(),
          numero: numero.trim(),
          bairro: bairro.trim(),
          cidade: cidade.trim(),
          estado: estado.trim(),
          cep: cep.trim(),
        });

        if (geoResult && geoResult.isPrecise && geoResult.lat !== 0 && geoResult.lng !== 0) {
          latFinal = geoResult.lat;
          lngFinal = geoResult.lng;
          setLatitude(geoResult.lat);
          setLongitude(geoResult.lng);
        } else if (geoResult && geoResult.precision === 'failed') {
          setErrorMsg(geoResult.errorMessage || 'Endereço não localizado com precisão. Verifique a rua e número antes de salvar.');
          setIsSaving(false);
          return;
        }
      }

      const payload = {
        nome: nome.trim(),
        slug: slug.trim().toLowerCase(),
        telefone: telefone.trim() || undefined,
        descricao: descricao.trim() || undefined,
        logo_url: logoUrl || null,
        banner_url: bannerUrl || null,
        endereco: endereco.trim() || undefined,
        numero: numero.trim() || undefined,
        bairro: bairro.trim() || undefined,
        cidade: cidade.trim() || undefined,
        estado: estado.trim() || undefined,
        cep: cep.trim() || undefined,
        latitude: latFinal ?? undefined,
        longitude: lngFinal ?? undefined,
      };

      console.log('[CONFIG] Salvando restaurante com coordenadas de origem:', restaurante.id, payload);
      const updated = await updateRestauranteDetails(restaurante.id, payload);

      if (updated) {
        updateRestaurante(updated);
      }

      setSuccessMsg('Informações da loja e coordenadas de origem salvas com sucesso!');
      onRefresh();
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      console.error('Erro ao atualizar dados da loja:', err);
      setErrorMsg(err.message || 'Erro ao salvar alterações no banco.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-orange-600 animate-spin" />
        <span className="text-xs font-medium text-stone-500">Carregando informações da loja...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Notifications */}
      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span className="font-semibold">{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Identidade da Loja */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-stone-200/80 shadow-xs space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-stone-100">
          <Store className="w-4 h-4 text-orange-600" />
          <h3 className="text-sm font-bold text-stone-900">Identidade do Restaurante</h3>
        </div>

        {/* Uploads de Imagens: Logo e Capa */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Logo Upload */}
          <div className="md:col-span-4">
            <ImageUpload
              value={logoUrl}
              onChange={setLogoUrl}
              folder="logo"
              aspectRatio="square"
              restauranteId={restaurante?.id}
              label="Logo do Restaurante"
              helperText="PNG ou JPG quadrado (500x500)"
              changeButtonText="Alterar logo"
            />
          </div>

          {/* Capa do Restaurante Upload */}
          <div className="md:col-span-8">
            <ImageUpload
              value={bannerUrl}
              onChange={setBannerUrl}
              folder="banner"
              aspectRatio="banner"
              restauranteId={restaurante?.id}
              label="Capa do Restaurante"
              helperText="Imagem horizontal recomendada (1200x400)"
              changeButtonText="Alterar capa"
            />
          </div>
        </div>

        {/* Campos de Informações: Nome, Slug, Telefone, Descrição */}
        <div className="space-y-4 pt-2 border-t border-stone-100">
          <div>
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
              Nome Comercial do Restaurante *
            </label>
            <input
              type="text"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex: Sabor & Brasa Hamburgueria"
              className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider">
                Link do Cardápio Digital (Slug) *
              </label>
              {slugStatus === 'checking' && (
                <span className="text-[11px] text-stone-400 flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Verificando link...
                </span>
              )}
              {slugStatus === 'available' && (
                <span className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                  <Check className="w-3 h-3" /> Link disponível
                </span>
              )}
              {slugStatus === 'taken' && (
                <span className="text-[11px] text-red-600 font-bold flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Link já em uso
                </span>
              )}
            </div>

            <div className="relative flex items-center">
              <span className="hidden sm:inline-flex items-center px-3 py-2.5 rounded-l-xl border border-r-0 border-stone-200 bg-stone-100 text-stone-600 text-xs font-mono select-none">
                {typeof window !== 'undefined' ? `${window.location.host}/cardapio/` : 'app/cardapio/'}
              </span>
              <span className="sm:hidden inline-flex items-center px-2.5 py-2.5 rounded-l-xl border border-r-0 border-stone-200 bg-stone-100 text-stone-600 text-xs font-mono select-none">
                /cardapio/
              </span>
              <input
                type="text"
                value={slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                placeholder="ex: life-food"
                className={`w-full px-3 py-2.5 text-xs sm:text-sm rounded-r-xl border bg-stone-50 text-stone-900 font-mono focus:outline-none focus:ring-2 ${
                  slugStatus === 'taken'
                    ? 'border-red-300 focus:ring-red-500/20 focus:border-red-500'
                    : 'border-stone-200 focus:ring-orange-500/20 focus:border-orange-500'
                }`}
                required
              />
            </div>
            <div className="flex flex-wrap items-center justify-between text-[11px] text-stone-400 mt-1.5 gap-2">
              <span>Este é o link que seus clientes usarão para acessar o cardápio digital.</span>
              {restaurante?.slug && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/cardapio/${restaurante.slug}`;
                      navigator.clipboard.writeText(url);
                      setSuccessMsg('Link do cardápio copiado!');
                      setTimeout(() => setSuccessMsg(null), 3000);
                    }}
                    className="text-orange-600 hover:text-orange-700 font-bold cursor-pointer transition"
                  >
                    Copiar Link
                  </button>
                  <span>•</span>
                  <a
                    href={`/cardapio/${restaurante.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-orange-600 hover:text-orange-700 font-bold cursor-pointer transition inline-flex items-center gap-0.5"
                  >
                    Abrir em nova aba ↗
                  </a>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Telefone / WhatsApp de Atendimento
              </label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-3" />
                <input
                  type="tel"
                  value={telefone}
                  onChange={(e) => setTelefone(formatPhoneNumber(e.target.value))}
                  placeholder="(11) 98765-4321"
                  className="w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
                Breve Descrição / Slogan
              </label>
              <input
                type="text"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Os melhores burgers artesanais na brasa da cidade"
                className="w-full px-3 py-2.5 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Endereço e Ponto de Origem da Loja */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-3 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-orange-600" />
            <h3 className="text-sm font-bold text-stone-900">Endereço do Estabelecimento & Ponto de Origem</h3>
          </div>
          <span className="text-[11px] text-stone-400">
            Origem para cálculo da taxa de entrega por distância
          </span>
        </div>

        {/* 1. CEP e Logradouro */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
              CEP do Estabelecimento *
            </label>
            <div className="relative">
              <input
                type="text"
                value={cep}
                onChange={handleCepChange}
                placeholder="00000-000"
                maxLength={9}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
              <div className="absolute right-3 top-2.5 text-stone-400">
                {isSearchingCep ? (
                  <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                ) : (
                  <Search className="w-4 h-4 text-stone-300" />
                )}
              </div>
            </div>
            <span className="text-[10px] text-stone-400 mt-1 block">
              Preenche rua, bairro, cidade e UF automaticamente
            </span>
          </div>

          <div className="sm:col-span-8">
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
              Logradouro (Rua / Avenida) *
            </label>
            <input
              type="text"
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
              onBlur={() => handleRecalculateCoordinates()}
              placeholder="Ex: Rua 24 ou Av. Minas Gerais"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
          </div>
        </div>

        {/* 2. Número, Bairro, Cidade e Estado */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
              Número *
            </label>
            <input
              ref={numeroInputRef}
              type="text"
              value={numero}
              onChange={(e) => setNumero(e.target.value)}
              onBlur={() => handleRecalculateCoordinates()}
              placeholder="Ex: 1500 ou S/N"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
              Bairro *
            </label>
            <input
              type="text"
              value={bairro}
              onChange={(e) => setBairro(e.target.value)}
              onBlur={() => handleRecalculateCoordinates()}
              placeholder="Ex: Setor Universitário"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
              Cidade *
            </label>
            <input
              type="text"
              value={cidade}
              onChange={(e) => setCidade(e.target.value)}
              onBlur={() => handleRecalculateCoordinates()}
              placeholder="Ex: Ituiutaba"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1">
              Estado (UF) *
            </label>
            <input
              type="text"
              value={estado}
              onChange={(e) => setEstado(e.target.value.toUpperCase().slice(0, 2))}
              onBlur={() => handleRecalculateCoordinates()}
              maxLength={2}
              placeholder="MG"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-200 bg-stone-50 text-stone-900 font-bold uppercase focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
          </div>
        </div>

        {/* 3. Ponto de Origem Encontrado (Visual Box Claro e Explícito) */}
        <div
          className={`p-4 rounded-2xl border transition-all ${
            latitude && longitude && geocodeInfo.status !== 'warning'
              ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
              : geocodeInfo.status === 'warning'
              ? 'bg-amber-50/80 border-amber-200 text-amber-950'
              : 'bg-stone-50 border-stone-200 text-stone-800'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`p-2 rounded-xl mt-0.5 ${
                  latitude && longitude && geocodeInfo.status !== 'warning'
                    ? 'bg-emerald-500 text-white'
                    : geocodeInfo.status === 'warning'
                    ? 'bg-amber-500 text-white'
                    : 'bg-stone-200 text-stone-600'
                }`}
              >
                {isGeocoding ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                 ) : latitude && longitude && geocodeInfo.status !== 'warning' ? (
                  <Compass className="w-5 h-5" />
                ) : (
                  <MapPin className="w-5 h-5" />
                )}
              </div>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    {latitude && longitude && geocodeInfo.status !== 'warning'
                      ? 'Ponto de Origem Definido com Sucesso'
                      : geocodeInfo.status === 'warning'
                      ? 'Atenção: Localização Pendente de Confirmação'
                      : 'Ponto de Origem para Cálculo de Entrega'}
                  </span>
                  {latitude && longitude && geocodeInfo.status !== 'warning' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      <CheckCircle2 className="w-3 h-3" />
                      {geocodeInfo.precision === 'exact'
                        ? 'Precisão Exata (Número)'
                        : geocodeInfo.precision === 'street'
                        ? 'Precisão na Rua'
                        : 'Localizado'}
                    </span>
                  )}
                </div>

                <div className="mt-1 text-xs space-y-0.5">
                  {latitude && longitude ? (
                    <>
                      <p className="font-mono font-bold text-emerald-900">
                        Latitude: {latitude.toFixed(6)} | Longitude: {longitude.toFixed(6)}
                      </p>
                      {geocodeInfo.displayName && (
                        <p className="text-[11px] text-emerald-700 max-w-xl truncate">
                          {geocodeInfo.displayName}
                        </p>
                      )}

                    </>
                  ) : (
                    <p className="text-[11px] text-stone-600">
                      {geocodeInfo.message ||
                        'Informe o CEP, rua e número da loja acima. O sistema calculará as coordenadas exatas da sua loja para servir como ponto de partida das entregas.'}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 w-full">
              <h4 className="text-xs font-bold text-stone-800 mb-2">Ajuste a localização no mapa</h4>
              <LocationMapPicker
                latitude={latitude}
                longitude={longitude}
                addressQuery={[endereco, bairro, cidade, estado, cep, 'Brasil'].filter(Boolean).join(', ')}
                onSelect={(lat, lng) => {
                  setLatitude(lat);
                  setLongitude(lng);
                  setGeocodeInfo({ status: 'warning', precision: 'manual', message: 'Ponto selecionado/ajustado no mapa. Confira antes de salvar.' });
                }}
              />
            </div>

            <button
              type="button"
              disabled={isGeocoding || isSearchingCep}
              onClick={() => handleRecalculateCoordinates()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 bg-white hover:bg-stone-50 text-stone-800 text-xs font-bold rounded-xl border border-stone-300 shadow-2xs transition cursor-pointer w-full sm:w-auto disabled:opacity-50 flex-shrink-0"
            >
              {isGeocoding ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-orange-600" />
              )}
              <span>Atualizar Coordenadas no Mapa</span>
            </button>
          </div>
        </div>
      </div>

      {/* Save Button Bar */}
      <div className="flex items-center justify-end pt-1">
        <button
          type="submit"
          disabled={isSaving}
          className="w-full sm:w-auto px-6 py-3 sm:py-2.5 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-sm shadow-orange-600/30 inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{isSaving ? 'Salvando Alterações...' : 'Salvar Informações da Loja'}</span>
        </button>
      </div>
    </form>
  );
};
