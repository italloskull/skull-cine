# Skull Cine (Desktop Windows)

Software desktop nativo para Windows com servidor local embutido, decodificação interna via FFmpeg, suporte a Torrent P2P e protocolo oficial de Addons.

## Como instalar

Execute **`dist-desktop\Skull-Cine-Instalador.exe`** (ou abra direto `dist-desktop\win-unpacked\Skull Cine.exe`).

Seus addons (como o **Torrentio**), biblioteca e histórico da versão anterior são migrados automaticamente para `%APPDATA%\Skull Cine\data\user-state.json`.

## Trocar o ícone quando a designer finalizar

1. Substitua `build\icon.ico` (multi-resolução 16–256px) e `build\icon.png` (256×256px).
2. Opcionalmente, substitua o monograma `SC` dentro de `.rail-logo` em `client\src\components\Layout.tsx` pela tag `<img src=... />`.
3. Rode `npm.cmd run dist:win` para gerar o novo instalador com o ícone atualizado.
