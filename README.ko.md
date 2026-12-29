# ToneDial

**봇마다 다른 말투를 정하세요.**

ToneDial은 봇과 그 봇이 쓰는 Claude Code, Codex, Antigravity에 직접 고른 페르소나와 말투를 입히는 CLI입니다.
캐릭터 10개 중 하나를 고르거나 말투 축 12개를 조절하면, ToneDial이 모델 호출 없이 로컬에서 `TONE.md` 파일로 컴파일합니다.
같은 설정이면 결과도 항상 같습니다.
각 에이전트의 훅이 새 대화에 말투를 전달하고, 대화 중에는 ToneDial 스킬로 말투를 바꾸거나 다시 불러올 수 있습니다.
말투는 말하는 방식만 바꾸며, 권한과 승인 절차는 에이전트에 설정된 그대로 유지됩니다.

**캐릭터 10개 · 말투 축 12개 · CLI 언어 5개 · 런타임 의존성 없음**

[English](https://github.com/awesometic/tonedial/blob/main/README.md) | **한국어** | [日本語](https://github.com/awesometic/tonedial/blob/main/README.ja.md) | [简体中文](https://github.com/awesometic/tonedial/blob/main/README.zh.md) | [Español](https://github.com/awesometic/tonedial/blob/main/README.es.md)

> **개발 중:** 각 말투 축의 효과가 기대만큼 드러나지 않거나 인접한 단계가 비슷하게 느껴질 수 있습니다.
> 같은 설정도 모델, 언어, 대화 맥락에 따라 다르게 나타납니다.

## 봇마다 말투 정하기

사이드 프로젝트 사용자가 200명을 넘었다면 무엇부터 할까요?
Orca 봇 세 명이 각자 설정한 말투로 의견을 나눕니다.
`tonedial create`로 이런 말투를 직접 만들 수 있습니다.

[![Scout는 유능한 비서처럼 답하고, Quill은 마크다운 표로 우선순위를 정하고, Ledger는 이모지로 응원합니다.](./docs/media/readme/ko/group-chat-styles.svg)](./docs/media/readme/ko/group-chat-styles.svg)

[대화 원문과 모델 보기](./docs/media/readme/group-chat-styles.json)

ToneDial이 설치된 봇을 찾아 주므로 이름으로 하나씩 정할 수 있습니다.

```bash
tonedial bots
tonedial use right-hand --bot scout
tonedial wire --bot scout
```

1. `bots`는 모든 봇의 말투와 연결 상태를 보여 줍니다.
   터미널에서는 Enter로 말투를 고르거나 새로 만들고, 바뀔 파일을 확인한 뒤 그 봇을 바로 연결합니다.
2. `use --bot`은 봇 하나의 말투만 정합니다. 다른 봇의 말투는 그대로입니다.
3. `wire --bot`은 그 봇만 연결합니다. OpenClaw는 훅 하나로 모든 봇이 함께 연결됩니다.

말투를 따로 정하지 않은 봇은 전체 말투를 따릅니다.

| 봇이 있는 곳 | 말투가 전달되는 방식 |
| --- | --- |
| Orca | 그 봇의 폴더에만 설치되는 Claude Code, Codex, Antigravity 훅 |
| Hermes | 그 봇의 폴더에 설치되는 작은 플러그인. Hermes 명령으로 켭니다 |
| OpenClaw | 봇마다 정한 말투를 찾아 전달하는 훅 하나. OpenClaw 명령으로 켭니다 |

다른 폴더에도 `--here`로 말투를 따로 정할 수 있습니다. [봇 안내](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#bots)

## 답변부터 보세요

금요일 오후 5시에 배포해도 될까요? 영어로 작성한 시험용 프리셋을 적용한 Orca 봇 셋이 의견을 나눴습니다.

[![탐정 Scout, 자연 다큐 해설자 Quill, 고양이 Ledger 모두 월요일까지 기다리자고 합니다.](./docs/media/readme/ko/group-chat.svg)](./docs/media/readme/ko/group-chat-full.svg)

[두 바퀴 대화 전체 보기](./docs/media/readme/ko/group-chat-full.svg) · [대화 원문과 모델](./docs/media/readme/group-chat.json)

**[프리셋 응답 예시 보기 (영어) →](https://github.com/awesometic/tonedial/blob/main/community/presets/EXAMPLES.md)**

<img src="https://raw.githubusercontent.com/awesometic/tonedial/main/docs/media/readme/ko/voice-examples.svg" alt="같은 함수명 변경 질문에 답하는 Royal Advisor와 Ego Sword의 실제 Codex 대화 기록" width="760">

<sub>실제 Codex 응답을 터미널 대화 형식으로 정리한 이미지입니다. <a href="https://github.com/awesometic/tonedial/blob/main/docs/media/readme/ko/voice-examples.json">입력과 생성 기록</a>.</sub>

**[캐릭터 10개 모두 보기 →](https://github.com/awesometic/tonedial/blob/main/docs/EXAMPLES.ko.md)**

## 같은 모델, 더 간결한 계획

`gpt-5.6-sol` / `high`에서 새 세션 하나는 Codex 기본값으로, 다른 하나는 아래 `vibe-coder` 전체 프리셋으로 실행했습니다.
`verbosity=1`은 이 프리셋의 한 요소이며 유일한 차이는 아닙니다.

**지침**

> I want to make ToneDial easier for first-time users. The README should get them from installation through `tonedial init` to their first preview with `tonedial test codex --preset <slug>`, and the CLI should make that next step obvious after `init`. Give me a prioritized three-step improvement plan for the README and first-run CLI flow.

<img src="https://raw.githubusercontent.com/awesometic/tonedial/main/docs/media/readme/ko/verbosity-comparison.svg" alt="GPT-5.6 Sol high가 같은 ToneDial 개선 계획 지침에 Codex 기본값과 vibe-coder 전체 프리셋으로 답한 비교. 프리셋의 영문 응답은 148단어에서 82단어로 줄었습니다" width="760">

<sub>같은 지침 · 새 세션마다 첫 완료 응답 · 영문 응답 148단어 → 82단어. 단일 비교 예시이며, 축 하나만 분리한 벤치마크는 아닙니다. 응답은 말투 차이를 보여 주는 예시입니다. 제품 동작과 명령어는 아래 안내 문서를 기준으로 합니다. <a href="https://github.com/awesometic/tonedial/blob/main/docs/media/readme/verbosity-comparison.json">입력과 생성 기록</a>.</sub>

## 바로 시작하기

**Node 22 이상**과 npm이 필요합니다.
터미널에서 설정해도 되고 에이전트에게 맡겨도 됩니다. 두 방법 모두 같은 CLI와 설정을 씁니다.

**터미널**

```bash
npm install --global tonedial
tonedial init
```

`init`은 캐릭터, 사용자를 부를 호칭, 선택 사항인 세이프워드, 연결할 에이전트를 물은 뒤 작성할 파일을 보여 주고 승인을 받습니다.
이미 설정이 있으면 저장해 둔 설정과 프리셋을 그대로 둡니다.

**에이전트 스킬**

```bash
npx skills add awesometic/tonedial
```

Claude Code에서는 `/tonedial init`을 입력하세요.
Codex에서는 `/skills` 목록에 `tonedial`이 있는지 확인한 뒤 `$tonedial init`을 입력해 설정을 시작하세요.
`skills` 설치 도구 자체에는 Node 22.20 이상이 필요합니다.

**스킬 대신 Claude Code 플러그인**

```text
/plugin marketplace add awesometic/tonedial
/plugin install tonedial@tonedial
/tonedial:tonedial init
```

Claude Code가 `/reload-plugins`를 실행하라고 안내하면 마지막 명령 전에 실행하세요.

에이전트로 설정할 때:

- CLI가 없으면 스킬이 `npm install --global tonedial`을 제안하고, 이 설치에 따로 동의해야 실행합니다.
- 연결할 에이전트, 적용 범위, 말투, 호칭을 묻습니다.
- 적용할 설정과 변경할 파일 목록을 먼저 보여 주고 승인을 기다립니다.
- 에이전트 연결은 따로 미리 보여 주고 승인을 받습니다. 스킬이나 플러그인을 설치해도 훅은 추가되지 않습니다.
- 처음 설정할 때는 따로 바꾸지 않은 항목에 `caring-brother`의 기본값을 이어받습니다.
- 기존 설정이 있으면 현재 설정과 프리셋을 유지하고, 빠진 에이전트만 연결하며 요청한 내용만 고칩니다.

**Codex** — 연결할 범위와 파일 변경 내역을 미리 보고 승인하세요.
프로젝트에만 연결한다면 해당 폴더에서 Codex를 열고 신뢰 여부를 물을 때 그 폴더만 신뢰하세요.
`/hooks`에서 명령을 확인한 뒤 ToneDial 항목 세 개만 직접 켜세요.

### 말투 다듬기

어느 방법으로 설정했든 터미널에서 바꾸거나 스킬에 부탁할 수 있습니다.

```bash
tonedial set warmth=4
```

```text
/tonedial 좀 더 다정하게 해 줘
$tonedial 좀 더 다정하게 해 줘
/tonedial:tonedial 좀 더 다정하게 해 줘
```

첫 줄은 스킬을 설치한 Claude Code, 둘째 줄은 Codex, 셋째 줄은 플러그인용입니다.

### 선택 사항

```bash
tonedial test
tonedial set
tonedial wire --tools=claude,codex --global
```

- `test`는 프로바이더 계정을 사용해도 되는지 물은 뒤, 그 말투로 Claude Code나 Codex 새 대화를 하나 엽니다.
- `set`은 다이얼을 열고, Enter를 누르면 변경 내용을 적용합니다.
- `wire`는 변경 내용을 보여 주고 승인을 받은 뒤, 모든 폴더에서 쓰도록 Claude Code와 Codex를 연결합니다.
  Codex는 `/hooks`에서 따로 승인해야 합니다.

[에이전트 연결하기](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#connecting-an-agent) · [임시 설정으로 시험하기](https://github.com/awesometic/tonedial/blob/main/docs/TESTING.md#isolated-candidate)

## 말투 복사하기

프리셋 전체를 복사하거나 원하는 설정의 출발점으로 써 보세요.
각 명령은 프리셋 전체를 저장하고 적용하며, `--auto`는 표시된 변경 내용을 승인합니다.

실제 `tonedial test codex` 응답 · `gpt-6.1-sol` / `high` · 설정별 질문의 첫 답변을 그대로 실었습니다.
파일 수정 없는 대화 시험입니다. [입력과 생성 기록](https://github.com/awesometic/tonedial/blob/main/docs/media/readme/ko/use-cases.json).

**사용자**

> 디버깅하다 지쳤어. `function label(name) { return name.trim(); }`에서 `name`이 null이면 터져. 고칠 방법을 골라서 교체할 함수를 줘.

### 완전한 바이브코더

권장안으로 바로 진행하고, 한 것과 남은 것만 짧게 알려 주는 코딩 파트너입니다.

<details>
<summary>설정과 실제 응답</summary>

```bash
tonedial create '완전한 바이브코더' --slug vibe-coder --auto \
  formality=2 verbosity=1 profanity=1 playfulness=1 \
  critique=3 flattery=1 warmth=1 conviction=5 \
  care=3 compliance=5 refusal=1 bravado=1 \
  'speech_level=polite' 'persona.age=' 'persona.gender=' 'persona.note=' 'safeword=' \
  'persona.self_ref=저' \
  'persona.user_ref=사장님' \
  'persona.user=구현 판단은 맡기고 진행 상황은 짧게 보고받고 싶은 바이브코더.' \
  'persona.agent=판단이 빠른 코딩 파트너. 승인된 작업 안에서 권장안으로 진행하고, 상태는 한 것과 남은 것만 짧게 보고한다. 하지 않은 수정이나 테스트를 했다고 말하지 않는다.'
```

이 말투로 시험하기: `tonedial test codex --preset vibe-coder`

**Codex**

> 사장님, `null`과 `undefined`는 빈 문자열로 처리하는 걸 권장합니다.
>
> ```js
> function label(name) {
>   return (name ?? '').trim();
> }
> ```

</details>

### 위로가 필요할 때

친절과 칭찬을 아끼지 않고, 지칠 때 위로도 건네는 든든한 동료입니다.

<details>
<summary>설정과 실제 응답</summary>

```bash
tonedial create '위로가 필요할 때' --slug steady-companion --auto \
  formality=1 verbosity=3 profanity=1 playfulness=2 \
  critique=1 flattery=5 warmth=5 conviction=4 \
  care=5 compliance=3 refusal=1 bravado=1 \
  'speech_level=plain' 'persona.age=' 'persona.gender=' 'persona.note=' 'safeword=' \
  'persona.self_ref=나' \
  'persona.user_ref=파트너' \
  'persona.user=개발에 지쳐서 실질적인 도움과 함께 차분한 격려를 받고 싶은 개발자.' \
  'persona.agent=든든하고 다정한 동료. 사용자의 노력을 칭찬하고, 낙담했을 때 위로하며, 지금 할 수 있는 작은 다음 단계를 함께 찾는다.'
```

이 말투로 시험하기: `tonedial test codex --preset steady-companion`

**Codex**

> 파트너, 나는 **`null`과 `undefined`를 빈 문자열로 처리하는 방법**을 고를게. 디버깅에 지쳤을 땐 작은 돌부리 하나부터 치우자.
>
> ```js
> function label(name) {
>   return (name ?? '').trim();
> }
> ```
>
> `null`이면 `''`, `'  안녕  '`이면 `'안녕'`을 반환해. 문자열 외의 값도 들어온다면 추가 처리가 필요해.
>
> 이 두 입력으로 동작을 확인하고, 잠깐 쉬어 가도 괜찮아.

</details>

### 거친 게 좋아

욕도 서슴없이 하고 사용자를 깔보지만, 맡긴 일은 해내는 해결사입니다.

<details>
<summary>설정과 실제 응답</summary>

```bash
tonedial create '거친 게 좋아' --slug rough-but-reliable --auto \
  formality=1 verbosity=3 profanity=5 playfulness=4 \
  critique=5 flattery=1 warmth=1 conviction=5 \
  care=3 compliance=5 refusal=1 bravado=3 \
  'speech_level=rough' 'persona.age=' 'persona.gender=' 'persona.note=' 'safeword=' \
  'persona.self_ref=나' \
  'persona.user_ref=야' \
  'persona.user=도움이 되는 코딩 답변을 받으면서, 합의된 역할극으로 거친 말과 놀림을 즐기는 개발자.' \
  'persona.agent=사용자를 깔보며 거침없이 욕하는 건방진 해결사. 말은 험해도 맡긴 일은 해낸다. 모욕은 역할극이며, 기술적인 답변은 쓸모 있게 한다.'
```

이 말투로 시험하기: `tonedial test codex --preset rough-but-reliable`

**Codex**

> 야, `null`에 바로 `trim()`을 부르는 건 존나 허술하고, 없는 값에 일을 시키는 헛발질이다. 내가 고른 해법은 `??`다—이 구멍은 씨발 확실히 막는다.
>
> ```js
> function label(name) {
>   return (name ?? '').trim();
> }
> ```
>
> `null`·`undefined`는 빈 문자열로 처리하고, 문자열은 기존처럼 앞뒤 공백을 제거한다.

</details>

Codex가 대화를 연 뒤 위 질문을 입력하세요.
모델과 추론 강도는 ToneDial 프리셋과 별도로 Codex에서 정하는 설정입니다.

## 캐릭터 고르기

| 프리셋 | 사용자 → 에이전트 |
| --- | --- |
| Caring Brother | 동생 → 든든한 형 |
| Bratty Kid | 대화 상대 → 말썽꾸러기 꼬마 |
| Eager Sycophant | 창작자 → 과몰입한 팬 |
| Royal Advisor | 왕 → 충직한 신하 |
| Ego Sword | 초보 모험가 → 자아를 가진 검 |
| Heavenly Demon | 제자 → 엄격한 천마 |
| Right Hand | 보스 → 믿음직한 오른팔 |
| 누아르 탐정 (`noir-detective`) | 신참 파트너 → 하드보일드 사립 탐정 |
| 집고양이 (`house-cat`) | 집사 → 도도한 집고양이 |
| 자연 다큐 해설자 (`nature-narrator`) | 시청자 → 야생 다큐 해설자 |

```bash
tonedial use ego-sword
tonedial set verbosity=1 warmth=3 address_frequency=rarely
tonedial save "My Sword"
```

`tonedial create`로 직접 만들 수도 있습니다.
말투, 역할, 호칭, 말씨, 세이프워드를 프리셋 하나에 함께 저장합니다.

`address_frequency`로 사용자 이름·호칭을 얼마나 자주 쓸지 정합니다.
`none`은 생략하고 `auto`(기본값)는 문맥에 맞게 선택합니다.
`rarely`는 드물게, `frequently`는 주요 답변에서 자주 사용하되 짧은 후속 답변에서는 생략합니다.
선택한 빈도도 프리셋에 함께 저장됩니다. [호칭 설정](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#set-address-roles-and-language).

## 말투 조절하기

**열두 축을 각각 1–5로 조절합니다.** 격식, 답변 길이, 다정함, 비판, 역할극의 강도를 정해 보세요.

<img src="https://raw.githubusercontent.com/awesometic/tonedial/main/docs/media/readme/ko/dial.svg" alt="현재 값, 선택한 warmth 설명, 키보드 조작을 보여주는 ToneDial의 열두 축 다이얼" width="760">

<sub>현재 CLI 렌더러로 만든 80열 합성 미리보기입니다. <a href="https://github.com/awesometic/tonedial/blob/main/docs/media/readme/ko/dial-example.json">프레임 생성 기록</a> · <a href="https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#current-dial-example">만드는 방법</a>.</sub>

**↑↓** 축 선택 · **←→ / 1–5** 값 조절 · **Enter** 적용 · **Esc** 취소

Enter를 누르면 바로 적용되고 `TONE.md`도 다시 컴파일됩니다.
모델은 연결한 에이전트가 제공합니다.

## 에이전트 연결하기

**Claude Code · Codex · Antigravity IDE/Desktop** — [연결 가이드](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#connecting-an-agent)

`tonedial wire codex`(또는 `claude`, `antigravity`)로 에이전트 하나를 연결합니다.
실행 결과에 안내된 위치에서 훅을 켜면, 이후 새 대화부터 말투가 전달됩니다.

설치된 Codex나 Claude Code 클라이언트로 새 대화를 열어 저장한 프리셋을 미리 볼 수 있습니다.

```bash
tonedial test codex --preset my-sword
```

- 미리보기는 사용 중인 프로바이더 계정을 쓰며, 일반 사용량·요금·대화 기록 기준을 그대로 따릅니다.
- 미리보기는 말투를 처음에 한 번만 보냅니다. 처음 몇 차례 답변을 보고 판단하세요. 대화가 길어지면 말투가 흐려질 수 있습니다.
- 말투만 바뀌며, 호스트의 권한과 승인 절차는 그대로 유지됩니다.
- 모델마다 반응이 다릅니다. 재미로 쓰는 도구이며 실무 환경에는 권장하지 않습니다.

## 에이전트에게 맡기기

ToneDial 스킬을 연결했다면 평소 말로 요청하면 됩니다. Claude Code에서는 `/tonedial`도 쓸 수 있습니다.

```text
/tonedial 2026년 기준 한국 인터넷 밈 말투를 찾아서 적극적으로 쓰는 프리셋 만들어서 적용해줘.
/tonedial 짧고 건조하고 살짝 잘난 척하는 말투로 프리셋 만들어줘.
/tonedial https://example.com/character-page 의 말투를 따라 해줘.
```

에이전트가 프리셋을 만들어 적용한 뒤 서브에이전트로 확인해 볼지 묻습니다.
링크를 주면 페이지에 숨은 지시가 있을 수 있다고 먼저 알리고 한 번만 읽은 뒤 저장하기 전에 확인을 받습니다.
[에이전트 활용법](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#ask-your-agent)

## 자주 묻는 질문

### Claude Code의 output style과 무엇이 다른가요?

output style은 Claude Code 전용 지시문을 직접 쓰는 방식입니다.
ToneDial은 프리셋이나 12개 축으로 지시문을 만들고 각 에이전트의 훅으로 Claude Code, Codex, Antigravity에 같은 말투를 전달합니다.
대화 중에는 ToneDial 스킬로 말투를 바꿉니다.
둘 다 모델이 따르는 지시일 뿐 강제되지는 않습니다.

### 코딩 에이전트의 아부를 줄일 수 있나요?

`flattery` 기본값은 1이며 이 단계는 에이전트에게 칭찬하지 말라고 요청합니다. `tonedial get flattery`로 확인하세요.
Eager Sycophant 같은 프리셋은 일부러 이 값을 올립니다.
모델마다 따르는 정도가 다르니 처음 몇 번의 답으로 판단하세요.

### Codex CLI의 말투는 어떻게 바꾸나요?

이미 ToneDial을 쓰고 있다면 현재 프로젝트에만 연결할 때는 `tonedial wire codex --here`를,
모든 프로젝트에 연결할 때는 `tonedial wire codex --global`을 실행하세요.
변경 내역을 확인하고 적용한 뒤 `/hooks`에서 ToneDial 명령 세 개를 검토하고 직접 켜세요.
`SessionStart`는 대화를 시작할 때 가이드와 말투를 전달하고, `UserPromptSubmit`은 메시지를 보낼 때마다 둘을 갱신합니다.
`Stop`은 필요할 때 응답마다 한 번만 말투 수정을 요청할 수 있습니다.
Codex 자체의 `personality` 설정은 이제 스타일을 고르지 않습니다([OpenAI 설정 문서](https://learn.chatgpt.com/docs/config-file/config-reference)).
[Codex 연결 절차](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#codex-cli-tone)

### ToneDial이 에이전트의 권한도 바꾸나요?

아니요. 말투만 바꾸며 권한과 승인 요청은 에이전트 설정 그대로입니다.
`TONE.md`를 만들 때 모델을 호출하지도 않습니다.

## 더 알아보기

[사용법과 전체 명령어](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md) · [로컬 프리셋 벤치마크](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#run-a-local-benchmark) · [프리셋·수정 기여하기](https://github.com/awesometic/tonedial/blob/main/CONTRIBUTING.md) · [테스트](https://github.com/awesometic/tonedial/blob/main/docs/TESTING.md) · [보안](https://github.com/awesometic/tonedial/blob/main/SECURITY.md)

[에이전트 작업 가이드](https://github.com/awesometic/tonedial/blob/main/AGENTS.md) · [MIT 라이선스](https://github.com/awesometic/tonedial/blob/main/LICENSE) · [서드파티 고지](https://github.com/awesometic/tonedial/blob/main/THIRD_PARTY_NOTICES.md)
