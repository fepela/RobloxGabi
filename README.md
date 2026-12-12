# Mundo do Gabi 🌎

Jogo de cidade de faz de conta, **offline**, feito para tablet Android.
Sem chat, sem jogadores reais, sem anúncios e sem compras.

## O que tem
- Câmera em terceira pessoa, joystick na tela, botão de pular e de soco
- Praça central com chafariz e prédios em volta: Delegacia, Hospital, Banco, Mercado
- Escola, Bombeiros, Cinema, Lanchonete, Aeroporto, Parque e 16 casas
- Menu lateral: Avatar 👕, Casas 🏠, Veículos 🚗, Profissões 💼, Mapa 🗺️, Configurações ⚙️
- Veículos: carro, caminhonete, viatura, ambulância, caminhão de bombeiro, ônibus, kart
- Crianças amigas (personagens do jogo) que andam pela cidade, conversam e seguem você
- Ciclo de dia e noite; à noite aparecem zumbis (podem ser desligados nas Configurações)
  - A praça e os prédios são lugares seguros; zumbis viram fumaça ao amanhecer
- Tudo fica salvo no próprio tablet

## Como jogar no computador
Abra um servidor local na pasta e acesse `http://localhost:8000`:

```bash
python3 -m http.server 8000
```

Teclado: WASD anda, Espaço pula, F soca, E entra/sai do carro, mouse arrasta a câmera.

## Como instalar no tablet
1. Publique a pasta em um endereço HTTPS (ex.: GitHub Pages).
2. Abra o endereço no Chrome do tablet.
3. Menu ⋮ → **Adicionar à tela inicial** / **Instalar app**.
4. Depois de aberto uma vez, funciona sem internet.

## APK para Android
A cada entrega, o GitHub Actions monta o APK (pasta `android/`: um app que abre o jogo, com tudo dentro, sem precisar de internet) e publica no release **apk-latest**:
`https://github.com/fepela/RobloxGabi/releases/download/apk-latest/VilaGabi.apk`

Para cada APK novo instalar por cima do anterior sem perder o progresso, a chave de assinatura fica nos *secrets* do repositório (`ANDROID_KEYSTORE_B64` e `ANDROID_KEYSTORE_PASSWORD`). Sem eles, o APK sai com uma chave provisória.
