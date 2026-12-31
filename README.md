![FLARE OPS のスクリーンショット](./docs/images/screenshot.png)

# 🔥 FLARE OPS

[English](./README.en.md) | 日本語

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Durable Objects](https://img.shields.io/badge/Durable_Objects-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/durable-objects/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![three.js](https://img.shields.io/badge/three.js-WebGL-000000?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![cf CLI](https://img.shields.io/badge/cf_CLI-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/cf/)
[![License](https://img.shields.io/badge/License-MIT-blue)](./LICENSE)

**ブラウザで遊べるタクティカルFPS。オンライン対戦は Cloudflare の無料プランだけで動きます。**

- Live Demo: https://flare-ops.yoshihicode.workers.dev/
- 対応環境: PC のブラウザ（キーボードとマウス）。画面は日本語と英語（初回はブラウザの言語設定で決まり、メニュー右上のボタンで切り替え可能）

## 🎯 このプロジェクトについて

このプロジェクトは、**Cloudflare（Workers ＋ Durable Objects）でステートフルなアプリケーションを作るためのサンプル**です。

- ロビー用の Durable Object が 1 つ。部屋の一覧を SQLite ストレージに持つ
- 部屋ごとに Durable Object が 1 つ。参加者・ホスト・設定・キックしたブラウザ・パスワードのハッシュを持ち、**WebSocket Hibernation API** でメッセージを中継する
- ホストが抜けたら別の参加者をホストにする、切断や放置された部屋をアラームで片付ける、といった状態の後始末
- **Turnstile** で確認したブラウザだけが部屋を作成・参加できる（確認後は署名付きのセッション Cookie）
- 無料枠に収めるための設計（受信メッセージを減らす、待機中は休止させる）

ゲームの計算（bot・弾・当たり判定・ルール）は部屋を作った人のブラウザが行い、Durable Object は「部屋の状態を持ち、メッセージを中継する」役に徹しています。サーバーで計算する方式（サーバー権威型）のサンプルは [FLARE TANKS](https://github.com/yoshihicode/flare-tanks) を参照してください。

## 目次

- [特徴](#️-特徴)
- [操作](#-操作)
- [アーキテクチャ](#️-アーキテクチャ)
- [ディレクトリ構成](#-ディレクトリ構成)
- [セットアップ](#️-セットアップ)
- [設定](#️-設定)
- [デプロイ](#-デプロイ)
- [無料枠の目安](#-無料枠の目安)
- [既知の制約](#-既知の制約)
- [ライセンス](#-ライセンス)

## ⚙️ 特徴

- 🗺️ 11 のマップ：渓谷トラス橋、高層要塞、地下ドック・高架港湾、大都市、10 層高層ビル、3 層複合オフィスビル、密林・高床集落、田舎町の商店街、砂漠の村、化学プラント、地下鉄駅。高低差と屋内外のルートがあります。
- 🏁 8 つのモード：殲滅戦（ラウンド制）、キャプチャー・ザ・フラッグ、拠点制圧、チームデスマッチ、フリーフォーオール、脱出、拠点防御、キツネ狩り。
- 🔫 カービン・PDW・マークスマンライフル（3〜6 倍スコープ）・ショットガン・分隊支援機関銃（伏せで二脚）・ピストル。マガジン単位の弾薬、手榴弾とスモーク。復活時・ラウンドごとに主武装を選び直せます。
- 🌐 マルチプレイ：部屋の一覧、パスワード付きの部屋、チャット、キック、途中参加（TDM・拠点制圧・CTF）、空き枠の bot。チームデスマッチ・殲滅戦・拠点制圧・CTF に対応。

### 🎮 操作

| 操作 | キー |
| --- | --- |
| 移動 / ダッシュ | WASD / Shift |
| 射撃 / 精密照準 | 左クリック / 右クリック |
| しゃがみ / 伏せ | C / Z・X |
| 左右リーン | Q / E |
| 乗り越え・小ジャンプ | Space |
| リロード / 射撃モード切替 | R / B |
| 武器の切り替え | 1 / 2 |
| 次の出撃武器（倒れている間） | 1〜5 |
| 手榴弾 / スモーク | G / T |
| 回収・旗の確保・味方の手当て | F |
| 包帯 | H |
| スコープ倍率（M110） | マウスホイール |
| チャット（オンライン） | Enter |
| 一時停止メニュー | Esc |
| 性能・通信状態の表示 | F8 |

## 🏗️ アーキテクチャ

```mermaid
flowchart LR
    Host["ホストのブラウザ<br/>ゲームの計算（bot・弾・ルール）"] -- "静的ファイル" --> Assets["Workers Static Assets"]
    Guest["参加者のブラウザ"] -- "静的ファイル" --> Assets
    Host -- "/api/*" --> Worker["Worker<br/>セッション確認・ルーティング"]
    Guest -- "/api/*" --> Worker
    Worker -- "siteverify" --> Turnstile["Turnstile"]
    Worker --> Lobby["Lobby DO（1 つ）<br/>部屋の一覧"]
    Worker -- "WebSocket" --> Room["Room DO（部屋ごと）<br/>参加者・ホスト・中継<br/>Hibernation"]
    Room -- "人数・状態" --> Lobby
    Lobby --- LStore[("SQLite ストレージ<br/>rooms")]
    Room --- RStore[("ストレージ<br/>部屋の設定・キック・<br/>パスワードのハッシュ")]
```

入口は 1 つの Worker だけです。

- **静的ファイル**（ビルドした画面）は Workers Static Assets が配信します。`/api/*` だけ Worker のコードを通ります（`run_worker_first`）。
- **`POST /api/session`** は Turnstile のトークンを siteverify で確認し、署名付きのセッション Cookie を発行します（Turnstile が有効なときだけ）。
- **`GET/POST /api/rooms`** はロビーの Durable Object に部屋の一覧を問い合わせる／部屋を作ります。作成にはセッションが必要です。
- **`/api/rooms/:id/ws`** はその部屋の Durable Object への WebSocket です。Worker がセッションを確かめてから部屋につなぎ、部屋がパスワードとキックを確かめます。

### 試合中のメッセージの流れ

```mermaid
sequenceDiagram
    participant G as 参加者
    participant R as Room DO
    participant H as ホスト

    G->>R: st（自分の位置・姿勢、毎秒 20 回）
    R->>H: 転送
    G->>R: ev（撃った・投げた・回復した）
    R->>H: 転送
    H->>H: 当たり判定・ダメージ・bot・ルールを計算
    H->>R: snap（全員と bot の位置・得点・拠点や旗、毎秒 20 回）
    R-->>G: 全員に配信
    H->>R: ev（被弾・キル・リスポーン地点）
    R-->>G: 本人または全員へ
```

### Cloudflare の各機能の使い方

| 機能 | 用途 |
| --- | --- |
| **Workers** | 入口。`/api/*` をロビーと部屋の Durable Object に振り分ける。 |
| **Workers Static Assets** | ビルドした画面を配信する。SPA として、見つからないパスは `index.html` を返す。 |
| **Durable Objects（ロビー）** | 1 つだけ。部屋の一覧（名前・人数・状態・鍵の有無）を持ち、部屋からの報告で更新する。 |
| **Durable Objects（部屋）** | 部屋ごとに 1 つ。参加者とチーム、ホスト、部屋の設定、試合の状態、キックしたブラウザ、パスワードのハッシュを持ち、ホストと参加者のメッセージを中継する。 |
| **WebSocket Hibernation API** | 待機中の部屋はメッセージがなければ休止し、無料枠の Duration を使わない。接続ごとの情報（ID・名前）は WebSocket の attachment に持つ。 |
| **Durable Objects ストレージ（SQLite）** | ロビーの部屋一覧と、部屋の設定を休止をまたいで残す。無料プランでは SQLite 版が必要。 |
| **Durable Objects アラーム** | 30 秒ごとに切断済みの接続を確かめ、誰もいない部屋を片付ける。ロビーは 75 秒報告のない部屋を一覧から外す。 |
| **Turnstile** | 部屋の作成・参加の前に、自動化されたアクセスでないかを確認する。部屋の一覧は確認なしで見られる。 |

### 設計のポイント

- 🧠 **計算はホストのブラウザ、状態の管理は Durable Object。** シングルプレイと同じゲームエンジンをそのまま使え、Durable Object の CPU と Duration も小さく済みます。その代わり、ホストの PC の性能と回線に全員が左右され、ホストを信頼する前提になります。
- 🗂️ **部屋の状態は Durable Object が正。** 参加者・チーム・ホスト・試合中かどうかは部屋の Durable Object が決めて全員に配ります。ホストが抜けると試合は終わり、一番古い参加者が新しいホストになります。
- 💰 **受信を減らし、送信は気にしない。** Durable Object への受信メッセージは 20 通で 1 リクエストと数えられ、送信は無料です。参加者は状態を毎秒 20 回、ホストはスナップショットを毎秒 20 回送るだけで、配信は Durable Object がまとめて行います。bot はホストの中で動くので通信しません。
- 😴 **使っていない部屋は休ませる。** 待機中は Hibernation で休止し、最後の 1 人が抜けたら部屋を消します。
- 🎯 **遅延を感じさせない工夫。** ホストは全員の位置を 0.6 秒ぶん記録し、参加者の弾はその人の画面に映っていた瞬間の位置で判定します（最大 0.3 秒）。ほかの兵士は届く間隔とばらつきに合わせて 90〜260ms 遅らせて補間します。
- 🙈 **タブが裏に回っても止めない。** ホストのタブが非表示でも、Web Worker のタイマーでゲームの計算を続けます（描画だけ止まります）。
- 🔒 **パスワードは平文で持たない。** 部屋 ID を塩にした SHA-256 だけを保存します。キックはブラウザごとの ID で判定します。
- 🤖 **Bot 対策は 1 回の確認でまとめて。** Turnstile のトークンは 1 回しか検証できないため、確認に通ったら署名付きのセッション Cookie（`fo_session`、HMAC-SHA256、60 分、`HttpOnly; SameSite=Strict; Path=/api`）を発行し、作成と参加はこの Cookie で確かめます。ウィジェットは普段は表示されず（`interaction-only`）、Cloudflare が必要と判断したときだけ確認が出ます。Cookie が切れていたら画面が自動で確認し直して 1 回だけ再試行します。
- 🤝 **型と約束ごとを共有。** メッセージの型・設定の検証・プロトコルのバージョンは `src/net/protocol.ts` にまとめ、画面と Worker の両方から使います。

## 📁 ディレクトリ構成

```
flare-ops/
├── cloudflare.config.ts    # Worker・静的アセット・Durable Object（Lobby / Room）・上限・Turnstile のモード
├── vite.config.ts          # 画面のビルドと Cloudflare Vite プラグイン（Worker も一緒にビルド・実行）
├── package.json            # dev / dev:turnstile / build / preview / deploy / test
├── public/icons/          # favicon とアプリアイコン（scripts/make-icons.mjs で生成）
├── scripts/
│   └── make-icons.mjs      # アイコンを描くスクリプト（npm run icons、依存なし）
├── docs/
│   ├── spec.md             # ゲームの詳しい仕様
│   └── images/             # README の画像
├── server/
│   └── worker.ts           # Worker のルーティング、Lobby と Room の Durable Object
├── src/
│   ├── App.tsx             # 画面全体（タイトル・HUD・マルチプレイの切り替え）
│   ├── components/         # ブリーフィング、HUD、ミニマップ、マルチプレイの画面
│   ├── i18n/               # 表示言語の判定と日・英の切り替え（tx）
│   ├── net/
│   │   ├── protocol.ts     # 画面と Worker で共有するメッセージの型と検証
│   │   ├── session.ts      # WebSocket の接続・部屋の操作・通信量の計測
│   │   └── turnstile.ts    # Turnstile のウィジェットとセッションの確保
│   └── game/
│       ├── engine.ts       # ゲームループ、プレイヤー、bot の AI、モード、マルチプレイの同期
│       ├── worldMap.ts     # マップの生成（地形・建物・当たり判定・歩行面）
│       ├── maps/           # マップごとの組み立て
│       ├── *Layout.ts      # マップごとの配置の数値
│       ├── navGrid.ts      # bot の経路探索
│       ├── hitboxes.ts     # 部位ごとの当たり判定
│       ├── concealment.ts  # 茂み・草・迷彩ネットによる隠蔽
│       ├── weapons.ts      # 武器の性能
│       └── tuning.ts       # 調整用の数値（GAME_TUNING）
└── tests/                  # マップ・移動・経路・ルールのテスト、サーバーと Turnstile の E2E テスト
```

## 🛠️ セットアップ

開発とデプロイには Cloudflare CLI（[`cf`](https://developers.cloudflare.com/cf/)）と [Cloudflare Vite プラグイン](https://developers.cloudflare.com/workers/vite-plugin/)を使います（どちらも devDependencies に入っています）。設定は `cloudflare.config.ts` にあります。

### 必要なもの

- Node.js 22 以降（cf は Bun では動きません）
- Cloudflare アカウント（無料プランで十分）— デプロイするときだけ必要
- Turnstile のウィジェット — デプロイするときだけ必要（作り方は[デプロイ](#-デプロイ)）

### 1. クローンとインストール

```bash
git clone https://github.com/yoshihicode/flare-ops.git
cd flare-ops
npm install
```

### 2. 起動する

```bash
npm run dev      # http://localhost:3000
```

Vite の開発サーバーの中で、Worker と Durable Objects も本番と同じランタイム（workerd）で動きます。シングルプレイもマルチプレイもこれ 1 つで試せます（ブラウザのタブを 2 つ開き、片方で部屋を作って、もう片方から参加）。Cloudflare へのログインは不要で、Turnstile は無効なので、インターネットにつながっていなくても動きます。

部屋のデータはローカルの `.cloudflare/state` に保存されます。本番の Durable Object とは別です。

本番用のビルドをローカルで確かめるには：

```bash
npm run build && npm run preview      # http://localhost:3000
```

### 3. Turnstile を有効にして試す（任意）

```bash
npm run dev:turnstile                 # = vite --mode turnstile
```

Cloudflare 公式の[テスト用の鍵](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)（いつも成功する。localhost でも使える）で Turnstile を有効にして起動します。実際に siteverify を呼ぶので、インターネット接続が必要です。本番の鍵は使いません。モードごとの設定は `cloudflare.config.ts` にあります。

### 4. テスト

```bash
npm run lint          # 型チェック（画面・Worker・cloudflare.config.ts）
npm test              # 全マップをヘッドレスで生成し、床・スロープ・当たり判定、歩行グリッド、ルール、部位の当たり判定を検証
npm run test:server   # マルチプレイサーバーの E2E テスト（npm run dev の起動中に実行）
```

Turnstile とセッション Cookie のテストは、siteverify の代わりにローカルのモック（ダミーのトークンだけ成功）を使うモードで起動して実行します。Cloudflare に接続できなくても動きます。

```bash
npm run dev -- --mode turnstile-test  # 別のターミナルで
npm run test:turnstile
```

開発サーバーでは、F7（当たり判定）・F9（歩行グリッドと bot の経路）・F10（照準先までの経路）のデバッグ表示も使えます。

## ⚙️ 設定

### サーバーの上限（`cloudflare.config.ts` の `env`）

| 名前 | 既定値 | 内容 |
| --- | --- | --- |
| `MAX_PLAYERS_PER_ROOM` | `8` | 1 部屋の人間の最大人数。部屋を作る人はこの範囲で選ぶ |
| `MAX_BOTS_PER_ROOM` | `20` | 1 部屋の bot の最大数（両チームの人数がそろうように振り分け） |

### シークレットと Turnstile の設定

| 名前 | 種類 | 内容 |
| --- | --- | --- |
| `TURNSTILE_SITE_KEY` | シークレット | Turnstile のサイトキー（ブラウザに送られる公開の値）。**未設定なら Turnstile は無効** |
| `TURNSTILE_SECRET_KEY` | シークレット | Turnstile のシークレットキー（siteverify に使う） |
| `SESSION_SECRET` | シークレット | セッション Cookie の署名鍵（十分に長いランダムな文字列） |
| `TURNSTILE_SITEVERIFY_URL` | テスト専用 | siteverify の代わりに使う URL（`--mode turnstile-test` のモック用）。本番では設定しない |

本番ではこの 3 つを Worker のシークレットとして登録します（`cloudflare.config.ts` には書きません）。ローカルでは `--mode turnstile` / `--mode turnstile-test` のときだけ、`cloudflare.config.ts` がテスト用の値を入れます。サイトキーがあるのにシークレットキーか署名鍵がない場合は、保護なしで動かさず、部屋の作成・参加を拒否します（`turnstile-misconfigured`）。

### ゲームの調整値

| 内容 | 場所 |
| --- | --- |
| bot の行動・反応・武器・弾薬 | `GAME_TUNING.bot`（`src/game/tuning.ts`） |
| bot の索敵（発見までの時間・隠蔽） | `GAME_TUNING.bot.spot` |
| 描画品質（解像度・影・案内の閾値） | `GAME_TUNING.render` |
| 殲滅戦（人数・ラウンド・制限時間） | `GAME_TUNING.elimination` |
| CTF（旗・復活・制限時間） | `GAME_TUNING.ctf` |
| 当たり判定・ダメージ | `GAME_TUNING.hitbox` / `GAME_TUNING.damage` |
| 武器の性能 | `src/game/weapons.ts` |
| 通信の頻度・ラグ補正 | `src/game/engine.ts` の `NET_SEND_INTERVAL`・`LAG_COMP_MAX_SEC` など |

## 🚀 デプロイ

### 1. ログインしてデプロイ

```bash
npx cf auth login
npm run deploy                        # = cf deploy（ビルドしてアップロード）
```

`https://flare-ops.<あなたのサブドメイン>.workers.dev` で公開されます。Durable Object のクラスは `cloudflare.config.ts` の `exports`（`storage: "sqlite"`。無料プランではこちらが必要）から作られます。アップロードせずにビルドと確認だけするなら `npx cf deploy --dry-run` です。

### 2. Turnstile のウィジェットを作る

1. Cloudflare ダッシュボードの **Turnstile** でウィジェットを追加します。
2. **ホスト名**に、公開するホスト名を登録します（`https://` やパスは付けません）。
   - workers.dev で公開するなら `<あなたのサブドメイン>.workers.dev`（サブドメインも含まれるので `flare-ops.<あなたのサブドメイン>.workers.dev` も対象になります）
   - 独自ドメインならそのドメイン
3. **ウィジェットモード**は **Managed** にします（画面は `interaction-only` で表示するので、確認が必要なときだけ出ます）。
4. 作成後に表示される **サイトキー** と **シークレットキー** を控えます。

### 3. シークレットを登録する

値がシェルの履歴に残らないよう、`read -rs` で入力してから登録します。サイトキーは最後に登録してください（サイトキーだけある状態だと、部屋の作成・参加を拒否するため）。

```bash
read -rs V && npx cf workers secrets update TURNSTILE_SECRET_KEY --worker flare-ops --type secret_text --text "$V"   # シークレットキーを貼り付けて Enter
npx cf workers secrets update SESSION_SECRET --worker flare-ops --type secret_text --text "$(openssl rand -base64 32)"
read -rs V && npx cf workers secrets update TURNSTILE_SITE_KEY --worker flare-ops --type secret_text --text "$V"     # サイトキーを貼り付けて Enter
unset V
```

シークレットは登録した時点で有効になります。登録後に `npm run deploy` したら、`https://flare-ops.<あなたのサブドメイン>.workers.dev/api/config` の `turnstileSiteKey` にサイトキーが出ている（Turnstile が有効なまま）ことを確認してください。Turnstile を使わない場合は、3 つとも登録しなければ無効のまま動きます。

### ログの確認

```bash
npx cf observability tail --worker flare-ops
```

`cloudflare.config.ts` で Workers Logs（`observability`）を有効にしてあります。

マルチプレイのメッセージの形式（`src/net/protocol.ts`）を変えたときも、`npm run deploy` で画面と Worker が一緒に更新されます。

## 💰 無料枠の目安

- Durable Objects の無料プランは、1 日あたりリクエスト 10 万回・Duration 13,000 GB-s までです。WebSocket の受信は 20 通で 1 リクエストと数え、送信は数えません。
- 4 人で遊ぶと、ホストのスナップショット（毎秒 20 通）と参加者 3 人の状態（毎秒 20 通ずつ）で毎秒 80 通＝毎秒 4 リクエスト。1 日あたり約 7 時間遊べます。2 人なら約 14 時間です。
- 試合中の部屋はメッセージが流れ続けるので休止しません。Duration は 1 部屋あたり 1 日約 28 時間ぶん（128MB として）なので、通常はリクエスト数が先に上限になります。
- ホストの F8 表示に、推定リクエスト数／時と無料枠で遊べる時間の目安が出ます。
- 上限は UTC の 0 時（日本時間 9 時）にリセットされます。無料プランでは上限を超えるとエラーになり、課金はされません。

無料枠の内容は変わることがあります。数値は [Durable Objects の料金](https://developers.cloudflare.com/durable-objects/platform/pricing/) のページで確認してください。

## 🧩 既知の制約

- ホストのブラウザが計算するため、ホストを信頼する前提です（ホストは不正ができます）。ホストの PC の性能と回線が全員の遊び心地に影響します。
- ホストが抜けると試合は終わります（部屋は残り、別の参加者がホストになります）。
- 参加者とホストの通信は Durable Object を経由するので、直接つなぐより遅延が増えます。
- ログインと、IP ごとの部屋の作成数の制限はありません。Turnstile は部屋の作成・参加にだけかかり、部屋の一覧（`GET /api/rooms`）は誰でも見られます。
- キックはブラウザごとの ID で判定するため、別のブラウザやシークレットウィンドウからは入れてしまいます。確実に締め出すにはパスワードと併用してください。
- オンライン対応はチームデスマッチ・殲滅戦・拠点制圧・CTF だけです（フリーフォーオール・脱出・拠点防御・キツネ狩りはシングルプレイのみ）。
- PC 専用です（タッチ操作には対応していません）。

## 📄 ライセンス

[MIT](./LICENSE)
