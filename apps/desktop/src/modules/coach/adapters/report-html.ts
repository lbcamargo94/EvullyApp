import type { CoachReport, ReportSection } from '@evully/domain';
import tokens from '@evully/tokens/tokens.json';

/**
 * The report for the professional as one self-contained HTML page (README
 * §21.6), printed to PDF on the computer. No script, image or link: the
 * Content-Security-Policy allows only the inline style, so the page cannot
 * load anything. Every text is escaped. Colors come from the design tokens
 * (light theme, made for paper).
 */
const color = (name: keyof typeof tokens.color) => tokens.color[name].light;

const escape = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const list = (items: readonly string[], empty: string) =>
  items.length === 0
    ? `<p class="muted">${escape(empty)}</p>`
    : `<ul>${items.map((i) => `<li>${escape(i)}</li>`).join('')}</ul>`;

function section(s: ReportSection): string {
  const rows = s.rows
    .map(
      (r) =>
        `<tr><th scope="row">${escape(r.label)}</th><td>${escape(r.current)}</td><td>${escape(r.previous)}</td></tr>`,
    )
    .join('');
  return `<section><h3>${escape(s.title)}</h3><table><thead><tr><th scope="col">Indicador</th><th scope="col">Período</th><th scope="col">Anterior</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function exam(report: CoachReport): string {
  if (report.exam === null) return '';
  if (report.exam === 'missing') {
    return `<section><h3>Exames</h3><p class="muted">Nenhum exame lançado.</p></section>`;
  }
  const e = report.exam;
  const lab = e.laboratory ? ` · ${escape(e.laboratory)}` : '';
  const body =
    e.outOfRange.length === 0
      ? `<p class="muted">Todos os ${e.total} resultados dentro da faixa de referência do laboratório.</p>`
      : `<table><thead><tr><th scope="col">Marcador</th><th scope="col">Resultado</th><th scope="col">Referência do laboratório</th></tr></thead><tbody>${e.outOfRange
          .map(
            (r) =>
              `<tr><th scope="row">${escape(r.name)}</th><td class="off">${escape(r.value)} (${r.flag === 'below' ? 'abaixo' : 'acima'})</td><td>${escape(r.range)}</td></tr>`,
          )
          .join(
            '',
          )}</tbody></table><p class="muted">Só os resultados fora da faixa, de ${e.total} no exame.</p>`;
  return `<section><h3>Exames · ${escape(e.collectedOn)}${lab}</h3>${body}</section>`;
}

const STYLE = `
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: ${color('text')}; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  header { border-bottom: 2px solid ${color('brand')}; padding-bottom: 8px; margin-bottom: 14px; }
  h1 { font-size: 17pt; margin: 0 0 2px; }
  h2 { font-size: 12.5pt; margin: 18px 0 6px; color: ${color('brand-soft-foreground')}; }
  h3 { font-size: 11pt; margin: 14px 0 4px; }
  p, ul { margin: 0 0 6px; }
  ul { padding-left: 18px; }
  .muted { color: ${color('text-muted')}; }
  .cover { page-break-after: always; }
  .box { border: 1px solid ${color('border')}; border-radius: 6px; padding: 8px 12px; margin-bottom: 10px; }
  .off { color: ${color('danger')}; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 6px; table-layout: fixed; }
  thead th:first-child { width: 46%; }
  th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid ${color('border')}; vertical-align: top; }
  thead th { color: ${color('text-muted')}; font-weight: 600; }
  tbody th { font-weight: 400; }
  section { page-break-inside: avoid; }
  footer { margin-top: 18px; font-size: 9pt; color: ${color('text-muted')}; }
`;

/** The whole page; the person's own texts are escaped. */
export function renderReportHtml(report: CoachReport): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Relatório para o profissional</title>
<style>${STYLE}</style>
</head>
<body>
<div class="cover">
<header>
<h1>Relatório para o profissional</h1>
<p>${escape(report.profileName)} · ${escape(report.objective)}</p>
<p class="muted">${escape(report.period)} · ${escape(report.previousPeriod)} · Gerado em ${escape(report.generatedOn)}</p>
</header>
<h2>O que mudou</h2>
<div class="box">${list(report.changes, 'Sem registros suficientes para comparar.')}</div>
<h2>O que está fora da meta</h2>
<div class="box">${list(report.offTarget, 'Nada fora da meta no período.')}</div>
<h2>Perguntas para a consulta</h2>
<div class="box">${list(report.questions, 'Nenhuma pergunta anotada.')}</div>
<footer>${escape(report.notice)} Versão ${escape(report.version)}.</footer>
</div>
<h2>Números do período</h2>
${report.sections.map(section).join('\n')}
${exam(report)}
<footer>${escape(report.notice)}</footer>
</body>
</html>`;
}
