import React, { useState, useRef } from 'react';
import { Upload, X, Loader2, AlertCircle, RefreshCw, Trash2 } from 'lucide-react';
import { uploadImageToStorage } from '../../lib/supabase';

interface ImageUploadProps {
  value?: string | null;
  onChange: (url: string) => void;
  folder?: 'produtos' | 'categorias' | 'logo' | 'logos' | 'banner' | 'capa';
  restauranteId?: string;
  label?: string;
  helperText?: string;
  className?: string;
  aspectRatio?: 'square' | 'banner' | 'auto';
  changeButtonText?: string;
}

export const ImageUpload: React.FC<ImageUploadProps> = ({
  value,
  onChange,
  folder = 'produtos',
  restauranteId,
  label = 'Imagem',
  helperText = 'Formatos: JPG, PNG, WEBP até 5MB',
  className = '',
  aspectRatio = 'auto',
  changeButtonText,
}: ImageUploadProps) => {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File) => {
    setError(null);

    const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
    if (!validTypes.includes(file.type)) {
      setError('Formato inválido. Formatos suportados: JPG, PNG, WEBP, GIF ou SVG.');
      return;
    }

    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      setError('Arquivo muito grande. O limite máximo permitido é de 5MB.');
      return;
    }

    setIsUploading(true);
    try {
      const publicUrl = await uploadImageToStorage(file, folder, restauranteId);
      onChange(publicUrl);
    } catch (err: any) {
      console.error('Erro no upload da imagem:', err);
      setError(err?.message || 'Falha ao enviar imagem. Verifique sua conexão e tente novamente.');
    } finally {
      setIsUploading(false);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const isBanner = aspectRatio === 'banner' || folder === 'banner' || folder === 'capa';
  const defaultChangeText = changeButtonText || (isBanner ? 'Alterar capa' : 'Alterar logo');

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label className="block text-xs font-semibold text-stone-700 uppercase tracking-wider">
          {label}
        </label>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`relative border-2 border-dashed rounded-xl p-2 flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden ${
          isDragging
            ? 'border-orange-500 bg-orange-50/50'
            : 'border-stone-200 hover:border-stone-300 bg-stone-50/50 hover:bg-stone-50'
        } ${isBanner ? 'h-36 sm:h-40 w-full' : value ? 'h-36' : 'h-28'}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
          onChange={onFileSelect}
          className="hidden"
        />

        {isUploading ? (
          <div className="flex flex-col items-center gap-2 text-orange-600">
            <Loader2 className="w-6 h-6 animate-spin" />
            <span className="text-xs font-medium text-stone-600">Enviando imagem...</span>
          </div>
        ) : value ? (
          <div className="relative w-full h-full flex items-center justify-center group overflow-hidden rounded-lg">
            <img
              src={value}
              alt="Prévia"
              className={`w-full h-full rounded-lg ${
                isBanner ? 'object-cover' : 'object-contain'
              }`}
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="px-3 py-1.5 rounded-lg bg-white/95 text-stone-900 font-semibold text-xs shadow hover:bg-white flex items-center gap-1.5 transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-stone-700" />
                <span>{defaultChangeText}</span>
              </button>
              <button
                type="button"
                onClick={handleRemove}
                title="Remover imagem"
                className="p-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium text-xs shadow transition cursor-pointer flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline text-[11px]">Remover</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center p-2">
            <div className="w-8 h-8 rounded-full bg-stone-100 flex items-center justify-center text-stone-400 mb-1.5">
              <Upload className="w-4 h-4" />
            </div>
            <p className="text-xs font-medium text-stone-700">
              <span className="text-orange-600 font-semibold">Clique para enviar</span> ou arraste o arquivo
            </p>
            <p className="text-[11px] text-stone-400 mt-0.5">{helperText}</p>
          </div>
        )}
      </div>

      {/* Botões de Ação Rápidos quando há imagem carregada */}
      {value && !isUploading && (
        <div className="flex items-center justify-between text-[11px] pt-0.5 px-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            className="text-orange-600 hover:text-orange-700 font-semibold cursor-pointer transition flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{defaultChangeText}</span>
          </button>

          <button
            type="button"
            onClick={handleRemove}
            className="text-red-500 hover:text-red-700 font-medium cursor-pointer transition flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            <span>Remover</span>
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-1.5 text-xs text-red-600 mt-1 p-2 rounded-lg bg-red-50 border border-red-200/60">
          <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-500" />
          <span className="font-medium">{error}</span>
        </div>
      )}
    </div>
  );
};
