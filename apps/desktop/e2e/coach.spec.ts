import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerSaveDialog, createProfile, expect, go, test } from './fixtures';

test('the local Coach works while the AI stays hidden (README §21.5, §21.6)', async ({
  evully,
}) => {
  const { page } = evully;
  await createProfile(page, 'Ana');
  // "Por que este número?" beside the weight on the dashboard (README §21.6).
  await page.getByRole('button', { name: 'Por que este número? Peso (tendência)' }).click();
  const why = page.getByRole('dialog', { name: 'Peso (tendência)' });
  await expect(why).toContainText('média do peso de cada dia com pesagem nos últimos 7 dias');
  await expect(why).toContainText('Nenhuma pesagem nestes dias.');
  await page.keyboard.press('Escape');
  // The AI settings stay hidden until the test with a real key.
  await go(page, 'Configurações');
  await expect(page.getByRole('tab', { name: 'Geral' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Coach' })).toHaveCount(0);

  await go(page, 'Coach');
  await expect(page.getByText('sem IA e sem internet')).toBeVisible();
  await expect(page.getByText('Experimental')).toHaveCount(0);
  await expect(page.getByLabel('Sua pergunta')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fazer o check-in da semana' }).click();
  const answer = page.getByRole('listitem').filter({ hasText: 'O que foi bem' });
  await expect(answer).toContainText('O que faltou registrar');
  await expect(answer).toContainText('Nenhuma pesagem nos últimos 7 dias.');
  await expect(answer).toContainText('Montado no seu computador, sem IA');
  await expect(
    page.getByRole('button', { name: /^Check-in da semana · \d{2}\/\d{2} a \d{2}\/\d{2}/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ver os números usados' }).click();
  await expect(page.getByRole('dialog', { name: 'Números usados' })).toContainText(
    'coach.checkin@1',
  );
  await page.keyboard.press('Escape');

  // A ready-made question, answered on the computer over 30 days.
  await page.getByRole('button', { name: 'Nova conversa' }).click();
  await page.getByRole('button', { name: 'Como está meu sono?' }).click();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Não há sono registrado nos últimos 30 dias.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Como está meu sono\?/ })).toBeVisible();

  // A rule proposal: without the data, it says what is missing and proposes nothing.
  await page.getByRole('button', { name: 'Nova conversa' }).click();
  await page.getByRole('button', { name: 'Revisar minha meta' }).click();
  const review = page
    .getByRole('listitem')
    .filter({ hasText: 'Ainda não dá para revisar a meta:' });
  await expect(review).toContainText('Não há meta nutricional em vigor.');
  await expect(page.getByRole('button', { name: 'Aceitar' })).toHaveCount(0);
});

test('saves the report for the professional as a PDF (README §21.6)', async ({
  evully,
  dataDir,
}) => {
  const { page, app } = evully;
  await createProfile(page, 'Ana');
  await go(page, 'Coach');
  await page.getByLabel('Nova pergunta').fill('Posso aumentar o cardio?');
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.getByText('Posso aumentar o cardio?')).toBeVisible();

  const file = join(dataDir, 'relatorio.pdf');
  await answerSaveDialog(app, file);
  await page.getByRole('button', { name: 'Gerar relatório em PDF' }).click();
  await expect(page.getByText('Relatório salvo: relatorio.pdf')).toBeVisible();
  expect(readFileSync(file).subarray(0, 5).toString()).toBe('%PDF-');
});

// EVULLY_COACH=1 shows the hidden Coach outside the installed app. No call
// reaches the network here: "Testar conexão" and the chat answers are covered
// by the desktop tests with a fake provider (README §21.5).
test.describe('with the Coach shown', () => {
  test.use({ appEnv: { EVULLY_COACH: '1' } });

  test('turns the Coach on after the consent, saves and removes the key (README §21.5)', async ({
    evully,
  }) => {
    const { page } = evully;
    await createProfile(page, 'Ana');
    await go(page, 'Configurações');
    await page.getByRole('tab', { name: 'Coach' }).click();
    await expect(page.getByText('Experimental')).toBeVisible();

    await page.getByRole('switch', { name: /Ligar o Coach/ }).click();
    const consent = page.getByRole('dialog', { name: 'Antes de ligar o Coach' });
    await expect(consent).toContainText('Exames de saúde nunca são enviados');
    await consent.getByRole('button', { name: 'Concordo, ligar' }).click();
    await expect(page.getByRole('switch', { name: /Ligar o Coach/ })).toBeChecked();

    const key = page.getByLabel(/Chave de API da OpenAI/);
    await key.fill('curta');
    await page.getByRole('button', { name: 'Salvar chave' }).click();
    await expect(page.getByText('A chave parece curta demais')).toBeVisible();

    await key.fill('sk-e2e-not-a-real-key-0000000000');
    await page.getByRole('button', { name: 'Salvar chave' }).click();
    await expect(page.getByText('Chave salva neste computador.')).toBeVisible();
    await expect(page.getByText('sk-e2e-not-a-real-key')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Testar conexão' })).toBeVisible();
    await expect(page.getByText('Nenhuma chamada ainda.')).toBeVisible();

    // The Coach screen appears in the menu; without a model nothing is sent,
    // but the question and its context go through main and its schema.
    await go(page, 'Coach');
    await expect(page.getByText('Falta configurar o Coach')).toBeVisible();
    await expect(page.getByText('Exames de saúde nunca são enviados')).toBeVisible();
    await page
      .getByRole('group', { name: 'Módulos', exact: true })
      .getByRole('checkbox', { name: 'Sono' })
      .check();
    await page.getByLabel('Sua pergunta').fill('Como foi meu mês?');
    await page.getByRole('button', { name: 'Enviar' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'A pergunta não foi enviada' }),
    ).toContainText('Escolha um modelo');
    await expect(page.getByLabel('Sua pergunta')).toHaveValue('Como foi meu mês?');
    // The summaries go through the same checks: no model, nothing sent.
    await page.getByRole('button', { name: 'Resumo da semana' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'O resumo não foi pedido' }),
    ).toContainText('Escolha um modelo');
    // Without a nutrition target there is nothing to propose from (README §9.6).
    await expect(page.getByText('Defina uma meta em Configurações › Nutrição')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Propor meta nutricional' })).toBeDisabled();
    // Without a plan with exercises there is nothing to adjust (alpha.5).
    await expect(page.getByText('Crie um plano com exercícios em Treinos')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Propor ajuste de treino' })).toBeDisabled();
    await go(page, 'Configurações');
    await page.getByRole('tab', { name: 'Coach' }).click();

    await page.getByRole('button', { name: 'Remover chave' }).click();
    await page
      .getByRole('dialog', { name: 'Remover a chave deste perfil?' })
      .getByRole('button', { name: 'Remover' })
      .click();
    await expect(page.getByLabel(/Chave de API da OpenAI/)).toBeVisible();
  });
});
