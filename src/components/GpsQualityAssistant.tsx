import { mobileCopy } from "../lib/mobileLocale";
import {analyzeGpsQuality,type GpsQualitySample} from "../lib/gpsQualityIntelligence";
import {gpsAccuracyLabel} from "../lib/gpsPrecision";
const copy = mobileCopy.gpsQuality;

type Props={active:boolean;history:readonly GpsQualitySample[];now:number};
const trends={
  improving:"Melhorando",worsening:"Piorando",stable:"Estável",insufficient:"Aguardando leituras"
} as const;
/**
 * Explanatory, non-authoritative local guidance. No pretrained model and no
 * external AI calls are enabled. Location transmission is governed by the
 * existing session/team/consent/accuracy gates, never this assistant.
 */
export function GpsQualityAssistant({active,history,now}:Props){
  const summary=analyzeGpsQuality(active?history:[],now);
  return <section className="gps-quality-assistant" aria-label={copy.assistenteDeQualidadeGps}>
    <div className="gps-quality-heading">
      <strong>{copy.assistenteDeQualidadeGps}</strong>
      <span className="gps-quality-mode">{copy.analiseLocalSemIaExterna}</span>
    </div>
    <div className="gps-quality-stats">
      <span>{copy.tendencia}<b>{trends[summary.trend]}</b></span>
      <span>{copy.medianaEstimada}<b>{gpsAccuracyLabel(summary.medianAccuracyMeters)}</b></span>
      <span>{copy.leiturasRecentes}<b>{summary.sampleCount}</b></span>
    </div>
    <p className="gps-quality-advice" role="status" aria-live="polite">{summary.explanation}</p>
    <p className="gps-quality-footnote">{copy.asSugestoesSaoEstatisticasNao}</p>
  </section>;
}
