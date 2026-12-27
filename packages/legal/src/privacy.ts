import { ACCOUNT_DELETION_GRACE_DAYS, LEGAL_VERSION } from '@evully/domain';
import { CONTROLLER } from './controller';
import type { LegalText } from './types';

/** Política de privacidade (LGPD; README §27, BACKEND.md §14). */
export const PRIVACY_POLICY: LegalText = {
  slug: 'privacidade',
  title: 'Política de privacidade',
  version: LEGAL_VERSION,
  summary:
    'O Evully guarda seus dados no seu computador. Só quando você cria uma conta e conecta um perfil, uma cópia desse perfil vai para o servidor para sincronizar entre seus aparelhos. Não vendemos dados, não mostramos anúncios e você pode exportar ou excluir sua conta quando quiser.',
  sections: [
    {
      title: 'Quem é o controlador',
      paragraphs: [
        `O controlador dos dados pessoais tratados pelo Evully é ${CONTROLLER.name}, ${CONTROLLER.kind}. Para qualquer assunto sobre privacidade, inclusive para falar com o encarregado pelo tratamento de dados, escreva para ${CONTROLLER.email}.`,
      ],
    },
    {
      title: 'O que fica só no seu computador',
      paragraphs: [
        'O Evully para computador funciona sem conta e sem internet. Perfis, pesagens, medidas, alimentação, treinos, cardio, hábitos, sono, exames, fotos e conversas do Coach ficam num banco de dados no seu computador e não são enviados a ninguém.',
        'Os backups que o aplicativo faz também ficam no seu computador, na pasta que você escolher.',
      ],
    },
    {
      title: 'O que vai para o servidor quando você cria uma conta',
      paragraphs: [
        'A conta é opcional e serve para sincronizar um perfil entre seus aparelhos. Ao criá-la, tratamos:',
      ],
      items: [
        'nome, e-mail e senha (guardada só como resumo criptográfico, nunca em texto);',
        'se você entrar com o Google: nome, e-mail e o identificador da sua conta Google;',
        'os aparelhos conectados (nome e tipo) e, em cada sessão, o endereço IP e a identificação do aplicativo;',
        'os dados dos perfis que você conectar: perfil, peso, medidas, alimentação, treinos, cardio, hábitos e sono;',
        'as versões dos Termos de uso e desta política que você aceitou, com data e hora.',
      ],
    },
    {
      title: 'O que não vai para o servidor',
      paragraphs: [
        'Exames de saúde e o Coach continuam só no computador. Perfis que você não conectar a uma conta também.',
      ],
    },
    {
      title: 'Dados de saúde',
      paragraphs: [
        'Peso, medidas, alimentação, sono e treinos podem revelar informações sobre a sua saúde, que a LGPD considera dados sensíveis. Só os tratamos com o seu consentimento específico, dado ao aceitar esta política ao criar a conta ou conectar um perfil, e só para guardar e sincronizar esses dados para você.',
        'Esses dados nunca são usados para publicidade, nunca são vendidos e não entram em registros técnicos (logs).',
      ],
    },
    {
      title: 'Para que usamos os dados e com qual base legal',
      paragraphs: [],
      items: [
        'Criar e manter a sua conta e sincronizar seus perfis: execução do contrato (LGPD art. 7º, V) e, para os dados de saúde, o seu consentimento (art. 11, I).',
        'Enviar e-mails da conta (códigos de confirmação, redefinição de senha, aviso de exclusão): execução do contrato. Não enviamos e-mails de marketing.',
        'Proteger a conta contra acesso indevido (limite de tentativas, registro de sessões): legítimo interesse e cumprimento de obrigação legal (art. 7º, II e IX).',
        'Guardar o registro dos consentimentos: cumprimento de obrigação legal (art. 8º, § 2º).',
      ],
    },
    {
      title: 'Com quem compartilhamos',
      paragraphs: [
        'Não vendemos nem alugamos dados pessoais. Usamos apenas prestadores necessários para o serviço funcionar, que tratam os dados em nosso nome e segundo nossas instruções:',
      ],
      items: [
        'hospedagem do servidor e do banco de dados: um servidor contratado na Hostinger, em Campinas (SP), no Brasil;',
        'envio dos e-mails da conta: Resend, que recebe só o seu e-mail e o texto da mensagem; o envio sai de servidores em São Paulo, mas a empresa fica nos Estados Unidos;',
        'guarda das cópias de segurança: Google Drive; as cópias são criptografadas antes de sair do servidor, e o Google não consegue lê-las;',
        'o Google, só se você escolher entrar com o Google.',
      ],
    },
    {
      title: 'Transferência internacional',
      paragraphs: [
        'O Resend e o Google ficam fora do Brasil. Os dados que passam por eles são só os necessários (o seu e-mail e o texto da mensagem, no caso do Resend; cópias criptografadas, no caso do Google Drive), protegidos pelas garantias contratuais desses prestadores, conforme o art. 33 da LGPD.',
      ],
    },
    {
      title: 'Segurança',
      paragraphs: [
        'A comunicação com o servidor é sempre criptografada. A senha é guardada como resumo criptográfico, o acesso de cada perfil é restrito à conta dona dele e, no computador, a sessão fica protegida pelo cofre do sistema operacional. Se acontecer um incidente de segurança que possa trazer risco a você, avisaremos você e a ANPD.',
      ],
    },
    {
      title: 'Por quanto tempo guardamos',
      paragraphs: [
        `Os dados da conta ficam guardados enquanto ela existir. Ao pedir a exclusão, a conta fica bloqueada por ${ACCOUNT_DELETION_GRACE_DAYS} dias, período em que você pode desistir. Depois disso, a conta, os perfis conectados e tudo o que foi sincronizado são apagados de forma definitiva.`,
        'O banco de dados do servidor tem uma cópia de segurança criptografada por dia, guardada por até 30 dias. Dados excluídos somem dessas cópias quando elas vencem e só seriam usados para recuperar o serviço depois de uma falha.',
        'O que estiver no seu computador continua lá: a exclusão da conta não apaga os perfis locais.',
      ],
    },
    {
      title: 'Seus direitos',
      paragraphs: ['Pela LGPD (art. 18), você pode, a qualquer momento:'],
      items: [
        'confirmar que tratamos seus dados e acessá-los: em Configurações › Conta Evully › Exportar meus dados, que gera um arquivo JSON com tudo o que o servidor guarda;',
        'corrigir dados: pelo próprio aplicativo, e a correção é sincronizada;',
        'levar seus dados para outro serviço (portabilidade): com o mesmo arquivo exportado;',
        'excluir a conta e os dados do servidor: em Configurações › Conta Evully › Excluir conta;',
        'revogar o consentimento: desconectando o perfil ou excluindo a conta, sem custo;',
        `pedir informações sobre o tratamento ou fazer qualquer outra solicitação: pelo e-mail ${CONTROLLER.email};`,
        'reclamar à Autoridade Nacional de Proteção de Dados (ANPD).',
      ],
    },
    {
      title: 'Crianças e adolescentes',
      paragraphs: [
        'A conta só pode ser criada por maiores de 18 anos. Um perfil de criança ou adolescente só pode ser criado e conectado pelo pai, mãe ou responsável legal, que consente pelo tratamento (LGPD art. 14).',
      ],
    },
    {
      title: 'Mudanças nesta política',
      paragraphs: [
        'Quando esta política mudar, você será avisado no aplicativo e a sincronização só continua depois que você aceitar a nova versão. As versões anteriores continuam disponíveis mediante pedido.',
      ],
    },
  ],
};
