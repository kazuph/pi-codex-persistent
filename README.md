# pi-codex-persistent

Pi の通常のコーディングと、GPT-6.3 Astra の Persistent を同じ Codex App Server で実行する拡張です。`/persistent on` で長時間の作業に切り替え、`/persistent off` で元の推論強度に戻せます。

通常と Persistent の両方で Codex CLI **0.179.0** を使います。Pi から起動する実行ファイルを固定し、別バージョンが同じ組み込みスキルを更新し合う状況を避けます。動作確認環境は macOS arm64、Node.js 24、Pi 1.10.0 です。

## 導入

Codex CLI に ChatGPT アカウントでログイン済みで、ホームに `~/.codex/auth.json` があることを確認してください。別の拡張が `pi-codex` を登録している場合は、先にその拡張を無効にしてください。

```sh
pi install git:github.com/kazuph/pi-codex-persistent@v0.1.0
```

App Server 用のホームは `~/.pi/agent/codex-persistent/home` です。以下の操作は既存の Codex のログインをこの拡張と共有します。ファイルの中身を貼り付ける必要はありません。既存ファイルやリンクは上書きしません。

```sh
bridge_home="$HOME/.pi/agent/codex-persistent/home"
mkdir -p -m 700 "$bridge_home"
if [ -f "$HOME/.codex/auth.json" ] && [ ! -e "$bridge_home/auth.json" ] && [ ! -L "$bridge_home/auth.json" ]; then
  ln -s "$HOME/.codex/auth.json" "$bridge_home/auth.json"
fi
pi --list-models pi-codex
pi --model pi-codex/gpt-6.3-astra --thinking medium
```

ログインを OS のキーチェーンだけに保存している環境では、上記のファイル共有手順は使えません。拡張は API キーに自動で切り替えません。Pi を起動済みの場合は進行中の処理を終えてから `/reload` してください。

## 使い方

| 操作 | 動作 |
| --- | --- |
| `/persistent on` | Astra でアカウントの対応状況を確認して有効化 |
| `/persistent テストの失敗を調べて修正して` | 有効化して依頼を一度だけ送信 |
| `/persistent status` | 有効状態を表示 |
| `Esc` | 実行中の応答や `clock.sleep` を中断 |
| `/persistent off` | 通常の Astra に戻し、元の推論強度を復元 |
| `/persistent` | オンとオフを切り替え |

Pi 上の別名 `pi-codex-persistent/gpt-6.3-astra-persistent` は、App Server で `model = gpt-6.3-astra`、`effort = persistent` として送信します。Pi の推論強度の欄が `off` でも、ステータスの `∞ Persistent ON` が表示されていれば有効です。アカウントで非対応の場合は接続時にエラーを返します。モデル一覧の表示だけでは利用可否は確定しません。

## 何が実行されるか

- 通常のモデルは接続した App Server の一覧から選びます。Persistent の切り替えは Astra 専用です。長時間の実行で使用量が増える場合があります。
- ファイル編集やシェル操作には Pi 側のツールを使用します。App Server の組み込みシェルは無効です。Pi のツールには Pi 側の権限管理が適用されます。
- 待機には Persistent でのみ有効になる `clock.sleep` を使います。Pi の終了後やコンピューターのスリープ中は継続を保証しません。
- Pi の履歴と App Server のスレッドを照合します。モード変更後に別の会話が進んだ場合や対応するスレッドがない場合は、履歴から新しいスレッドを作ります。キャッシュの再利用量は変わることがあります。
- [pi-codex-context](https://github.com/kazuph/pi-codex-context) を併用すると、確認済みの拡張のツール説明と重複するスキル情報を短縮できます。

## テストと再生成

```sh
bun install --frozen-lockfile --omit=peer --ignore-scripts
bun run check:vendor
bun test ./tests
```

[上流の pi-codex-bridge](https://github.com/vanillagreencom/kendex/tree/main/pi-extensions/pi-codex-bridge) 1.1.0 に `patches/` の変更を適用して同梱しています。配布時の依存管理ツールに関係なく同じ変更が使われます。再生成は `bun run vendor` で行います。変更点はバージョンの検査、認証と機能の確認、2つのプロバイダーの分離、Persistent の推論強度と待機処理です。Codex の実行ファイルは依存パッケージから導入します。

上流コードは Copyright (c) 2026 Eli Dickinson、[MIT License](vendor/pi-codex-bridge/LICENSE) です。
