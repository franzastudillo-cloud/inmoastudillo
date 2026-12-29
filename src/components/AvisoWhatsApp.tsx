import React from 'react';

interface AvisoWhatsAppProps {
  enlace: string;
  onVolver: () => void;
}

// La web no guarda la solicitud: solo llega si el cliente pulsa enviar en WhatsApp.
export const AvisoWhatsApp: React.FC<AvisoWhatsAppProps> = ({ enlace, onVolver }) => (
  <div role="status" className="py-8 flex flex-col items-center text-center space-y-4">
    <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
      <span className="material-symbols-outlined text-[36px]" aria-hidden="true">send</span>
    </div>
    <h3 className="text-xl font-bold text-[#004215]">Falta un paso: envíe el mensaje</h3>
    <p className="text-xs text-[#41493f] max-w-xs leading-relaxed">
      Sus datos ya están escritos en WhatsApp. <b>Pulse enviar en WhatsApp</b> para que el Cbr. Daniel Astudillo reciba su solicitud.
    </p>
    <a
      href={enlace}
      target="_blank"
      rel="noopener noreferrer"
      className="px-5 py-3 rounded-lg bg-[#004215] hover:bg-[#1a5b28] text-white text-xs font-bold transition-colors shadow-md"
    >
      ¿No se abrió? Abrir WhatsApp
    </a>
    <button
      type="button"
      onClick={onVolver}
      className="text-xs font-bold text-[#41493f] hover:underline cursor-pointer"
    >
      Corregir mis datos
    </button>
  </div>
);
