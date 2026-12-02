import { createProfile, expect, go, test } from './fixtures';

/** `YYYY-MM-DD` in the machine's time zone (the app's), `offset` days from today. */
function localDate(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test('registers cardio, a habit and a night of sleep, then sees them in Progresso', async ({
  evully,
}) => {
  const { page } = evully;
  await createProfile(page, 'Ana');

  await go(page, 'Cardio');
  const cardio = page.getByRole('region', { name: 'Registrar cardio' });
  await cardio.getByRole('combobox', { name: 'Atividade' }).selectOption({ label: 'Corrida' });
  await cardio.getByRole('textbox', { name: 'Duração (min)' }).fill('30');
  await cardio.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByRole('region', { name: 'Histórico' })).toContainText('Corrida');
  await expect(page.getByRole('region', { name: 'Esta semana' })).toContainText('30 min');

  await go(page, 'Hábitos');
  await page.getByRole('button', { name: 'Adicionar exemplos' }).click();
  const day = page.getByRole('tabpanel', { name: 'Dia' });
  await expect(day.getByRole('checkbox').first()).toBeVisible();
  // check() verifies the box right after the click: it shows the new state at once.
  await day.getByRole('checkbox').first().check();
  await expect(day.getByRole('checkbox').first()).toBeChecked();

  await go(page, 'Sono');
  const night = page.getByRole('region', { name: 'Registrar noite' });
  // Last night, so the wake-up time is never in the future (the app refuses it).
  await night.getByRole('textbox', { name: 'Acordou no dia' }).fill(localDate(-1));
  await night.getByRole('textbox', { name: 'Deitou' }).fill('23:00');
  await night.getByRole('textbox', { name: 'Acordou', exact: true }).fill('07:00');
  await expect(night).toContainText('8h00');
  await night.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByRole('region', { name: 'Histórico' })).toContainText('8h00');

  await go(page, 'Progresso');
  await page
    .getByRole('group', { name: 'Período', exact: true })
    .getByRole('button', { name: '30 dias' })
    .click();
  await expect(page.getByRole('img', { name: /sono/i })).toBeVisible();
  await expect(page.getByRole('img', { name: /cardio/i })).toBeVisible();
  // README §20.3: the latest value is readable without hovering; this week is partial.
  const cardioChart = page.getByRole('region', { name: 'Cardio', exact: true });
  await expect(cardioChart).toContainText('30 min');
  await expect(cardioChart).toContainText('Semana atual (parcial)');
  const sleepChart = page.getByRole('region', { name: 'Sono', exact: true });
  await expect(sleepChart).toContainText('8h00');
  await sleepChart.getByRole('button', { name: 'Dia' }).click();
  await expect(sleepChart.getByRole('button', { name: 'Dia' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(sleepChart).toContainText('Último registro');
  // The same numbers as a table, one click away.
  await sleepChart.getByText('Ver como tabela').click();
  await expect(sleepChart.getByRole('table')).toContainText('8h00');

  // README §20.1: the same records in "Comparar períodos" and the habits card.
  const comparison = page.getByRole('region', { name: 'Comparar períodos' });
  await expect(comparison.getByRole('row', { name: /^Sono por noite/ })).toContainText(
    '8h00 (1 noite)',
  );
  await expect(comparison.getByRole('row', { name: /^Cardio \d/ })).toContainText(
    '1 sessão · 30 min',
  );
  await expect(page.getByRole('region', { name: 'Hábitos nos últimos 30 dias' })).toContainText(
    '1 de 30 dias',
  );
});
