# Rail Shooter

Protótipo de jogo de tiro de fliperama em que o iPhone é a arma e a TV é a tela. Sem aplicativo: o celular lê um QR code e a mira funciona pelo giroscópio.

Já existe uma fase completa em blocos cinza: a câmera anda sozinha, para em três pontos, os inimigos atacam e há um chefe no final. Gráfico, tema e história ainda não entraram.

## Como jogar

- Toque no celular para lançar energia. Você tem 8.
- Gire o pulso para trocar de poder. Reto é raio: gasta 1 e é instantâneo. Para a esquerda é fogo: gasta 2, demora um pouco e explode em área, até atrás de caixa. Para a direita é gelo: gasta 2, congela quem está perto da mira e o próximo golpe vale o dobro.
- Ao trocar de poder, o mundo desacelera por cerca de 1 segundo enquanto as mãos fazem os selos. Esperar os selos deixa o próximo golpe de graça. Atirar no meio interrompe os selos e o golpe sai na hora.
- A energia se espalha onde bate e volta sozinha: em cerca de 4 segundos se acertou, em 7 se errou. Derrubar um inimigo solta uma a mais.
- Passe a mira nas luzes azuis para puxar a energia na hora.
- O círculo em volta do inimigo fecha até ele atacar. Acerte antes.
- O botão Recalibrar no celular pausa o jogo. Depois dos dois tiros, ele volta de onde parou.
- O chefe só leva dano quando o núcleo abre. Os projéteis dele podem ser derrubados.

## Como rodar

Precisa de Windows, Google Chrome e Node 20 ou mais novo.

1. `npm install`
2. Baixe o [cloudflared](https://github.com/cloudflare/cloudflared/releases) para Windows e salve em `bin/cloudflared.exe`
3. Abra `Jogar.bat` para usar o monitor ou `Jogar na TV.bat` para usar a TV no HDMI
4. Leia o QR code com o celular na mesma rede Wi-Fi e atire nos dois cantos que aparecem na tela

Na TV, ligue o Modo Jogo. O script deixa só a TV ligada, na maior taxa de atualização próxima de 1080p, e devolve a configuração anterior quando o jogo fecha.

| Tecla | O que faz |
| --- | --- |
| `C` | Recalibra |
| `F` | Tela cheia |
| `T` | Alterna entre a fase e o treino de alvos |
| `1` `2` `3` | Trocam de poder ao jogar com o mouse (`M` na tela do QR) |
| `H` | Mostra ou esconde as mãos |
| `D` | Mostra dados de diagnóstico |
| `+` e `-` | Ajustam a compensação do atraso da tela |

## Como funciona

- O Safari só libera o sensor de movimento em HTTPS. O computador serve a página do celular direto pelo Wi-Fi, na porta 8443, com o certificado público do [local-ip.sh](https://local-ip.sh). A mira também vai direto, via WebRTC.
- Se o Wi-Fi direto não funcionar, o jogo abre um túnel da Cloudflare. Se ela falhar, tenta localhost.run, Serveo e Pinggy. `node server.mjs --tunnel` pula o Wi-Fi direto.
- O código só aparece depois que o endereço responde nesta rede.
- Cada tiro vai pelos dois caminhos e a tela descarta o repetido.
- Os dois tiros de calibração dão o centro e o tamanho da tela em graus. A proporção da tela corrige o erro de cada tiro.
- O filtro da mira segura o tremor da mão parada e solta quando ela se move rápido. Falhas curtas do Wi-Fi viram um deslize, sem salto.
- O tiro é julgado pelo que o jogador via na tela naquele instante.
- Enquanto o jogo roda, o Windows adia a busca por redes Wi-Fi, que trava a conexão.
- O túnel da Cloudflare continua vivo depois que o jogo fecha, então reabrir mostra o mesmo QR code na hora.

As partidas ficam gravadas em `logs/`, só no computador. Os scripts em `test/` leem essas gravações para medir atraso e precisão.

## Créditos

As mãos são próprias, esculpidas por `tools/hand.py`, que gera `public/models/hand.glb` (precisa de Python com numpy). Os selos e os golpes homenageiam Naruto, de Masashi Kishimoto. Projeto pessoal, sem fins comerciais.

## Testes

- `npm test`: cálculos da mira e regras da fase
- `npm run e2e`: jogo completo com um celular simulado (usa o Playwright instalado em `../bancada-visual`)
- `node test/seals.mjs`: desenha cada selo de frente e pela visão do jogador em `test/shots/seals.png`
- `node test/frames.mjs`: quadros por segundo na tela atual

## Personagem

`tools/hero.py` esculpe o corpo e a roupa em `public/models/hero.glb` (Python com numpy e o Blender, que reduz a malha). `node tools/hero-view.mjs` abre o visualizador em `http://localhost:8097`.

## Criar outra fase

`public/stage1.js` descreve a fase inteira: caminho da câmera, caixas, inimigos e ondas. `public/stage.js` tem as regras e `public/view.js` desenha. Os testes conferem se cada inimigo começa escondido e pode ser acertado.
