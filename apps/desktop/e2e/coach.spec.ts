import { createProfile, expect, go, test } from './fixtures';

// No call reaches the network here: "Testar conexão" is covered by the
// desktop tests with a fake provider (README §21.5).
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

  await page.getByRole('button', { name: 'Remover chave' }).click();
  await page
    .getByRole('dialog', { name: 'Remover a chave deste perfil?' })
    .getByRole('button', { name: 'Remover' })
    .click();
  await expect(page.getByLabel(/Chave de API da OpenAI/)).toBeVisible();
});
