# 대화형 답변

**설정 → Pi 및 모델 → 대화형 답변**에서 켜거나 끈다. 예전 이름은 Intelligence UI다. 꺼도 기존 대화의 설명과 선택지는 텍스트로 남는다. 진행 중에는 미완성 JSON을 표시하지 않는다. 원문 복사와 내보내기는 답변 데이터를 보존한다. 복사한 JSON에 이미지 파일 자체가 들어가지는 않는다.

## 시안 검토

`npm run build && npm run preview`로 띄운 임시 호스트의 일반 대화에서 **시안 비교 예시**를 보낸다. 실제 모델에는 “오늘 할 일과 주간 요약 두 안을 대화형 시안으로 보여 줘. 첫 번째 안은 모바일과 데스크톱을 나란히 비교해 줘.”처럼 요청한다. 모델이 항상 정해진 형식으로 응답하는 것은 아니다.

1. 장면 이름, 이전·다음 버튼, 좌우 방향키 또는 스와이프로 시안을 바꾼다. 좁은 화면에서는 한 장면에 포함된 여러 패널을 가로로 넘긴다.
2. 전체 화면에서는 같은 장면을 이어서 본다. 실제 이미지를 누르면 확대·축소·화면 맞춤이 가능하다. 닫기 또는 Esc로 돌아온다. **목업** 안의 버튼과 값은 예시이며 실행되지 않는다.
3. **입력창에 추가**를 누르면 해당 대화의 기존 초안 뒤에 제목과 선택이 붙는다. 문구를 고친 뒤 직접 보내야 한다. 미리보기, 선택, 체크, 닫기만으로는 전송·승인·설치되지 않는다. 응답 내부의 체크 상태나 슬라이더 값은 프로젝트 데이터가 아니다.

## 답변 형식

일반 문장과 함께 최상위 `orbit-ui` 코드 블록 하나를 사용한다. JSON은 10,000자 이하이며 정의되지 않은 필드는 허용하지 않는다. 예제, 텍스트 대체 표현, 이미지 목록은 내장 플러그인의 같은 스키마에서 나온다. 잘못된 블록은 오류와 코드 복사로 남고, 일반 코드 블록은 그대로 보인다.

````md
```orbit-ui
{
  "type": "gallery",
  "title": "작업 홈",
  "scenes": [
    {"label":"오늘","panels":[
      {"kind":"mockup","layout":"phone","caption":"모바일","accent":"green","heading":"오늘 할 일","rows":[{"label":"검토","checked":false}],"action":"추가"},
      {"kind":"mockup","layout":"desktop","caption":"데스크톱","heading":"일정","rows":[{"label":"검토","value":"14:00"}]}
    ]},
    {"label":"이번 주","panels":[{"kind":"mockup","layout":"card","caption":"요약","heading":"3개 완료"}]}
  ]
}
```
````

| 형식 | 상호작용 | 정의 |
| --- | --- | --- |
| `gallery` | 장면 1–8개, 고유 이름, 장면마다 패널 1–3개. 목업과 이미지를 함께 비교 | [갤러리](../plugins/gallery/visual.ts) |
| `chart`, `estimate` | 값 정렬·선택, 수량 변경과 합계 계산 | [기본 형식](../plugins/intelligence/visual.ts) |
| `checklist`, `choice`, `compare` | 여러 항목 체크, 한 항목 선택, 설명을 나란히 비교 | [기본 형식](../plugins/intelligence/visual.ts) |

### 실제 이미지

- 이번 메시지의 `[이미지 #1]`은 `{"kind":"image","attachment":1,"caption":"원본","alt":"첨부한 화면"}`으로 참조한다. 미리보기 호스트에서 이미지를 첨부하고 **이미지 확대 예시**를 보내 확인한다. 다른 실행의 첨부 번호, 임의 경로, 웹 주소, SVG, HTML, base64 입력은 허용하지 않는다.
- 실제 호스트의 일반 실행에서 `read`와 `bash`가 모두 허용되고 도구별 승인이 꺼져 있을 때만 호스트가 출력 폴더를 안내한다. 안내가 있을 때만 작업 폴더의 `.orbit-visuals/<실행 UUID>/`에 직접 만든 PNG·JPEG·WebP를 넣고 `{"kind":"image","file":"home.png","caption":"결과","alt":"작업 홈 화면"}`처럼 파일명으로 참조한다. 격리·위임·자동화·커넥터·앱 제어·단체방 발화에는 이 권한을 부여하지 않는다.
- [호스트](../server/visuals.ts)는 완료 시에만 파일을 읽는다. 링크, 일반 파일이 아닌 항목, 경로 이탈, 8 MiB 초과 파일을 거부한다. 답변당 이미지 참조 최대 8개, 파일 입력 합계 16 MiB, 긴 변 1,800px 이하로 재인코딩한 PNG 한 장 3 MiB·합계 8 MiB까지 저장한다. 원본은 자동으로 지우지 않는다. 승인된 출력만 넣고 저장소에서는 해당 폴더를 제외한다. 재시도는 저장된 미리보기만 다시 요청한다.
- 데스크톱 `POST /api/visual`과 기기 인증이 필요한 `POST /api/mobile/v1/visual`은 `{run,source:{file}}` 또는 `{run,source:{attachment}}`만 받는다. 완료된 실행의 저장본만 제공하며 보관한 대화나 기능을 끈 상태에서는 불러오지 않는다. iOS는 Swift가 호스트에 요청하며 WebView에 네트워크 권한을 열지 않는다.

## 내장 플러그인으로 형식 추가

[플러그인 호스트](architecture.md#내장-플러그인)는 신뢰하는 소스에서만 등록한다. 프로젝트 앱을 설치해도 답변 렌더러나 호스트 도구가 추가되지 않는다.

1. [갤러리 매니페스트](../plugins/gallery/plugin.json)를 참고해 `plugins/<id>/plugin.json`에 `{"slot":"visual","id":"score","title":"평점"}`을 선언한다. 플러그인 ID와 형식 ID는 구분한다.
2. `visual.ts`에서 [defineVisual](../shared/visual.ts)로 제한된 데이터, 유효한 예제와 텍스트 대체 표현을 정의하고 `export default {visual:{score}}`로 제공한다. 브라우저·서버가 함께 읽으므로 DOM과 호스트 코드를 넣지 않는다.
3. `presentation.tsx`에서 [VisualFrame](../web/visual-host.tsx)과 `Spec<'score'>`를 사용하고 [같은 키로 내보낸다](../plugins/gallery/presentation.tsx). 선택 결과는 `selection`으로 전달하고 직접 전송하지 않는다. 앱 설치나 원격 호출이 필요하면 [프로젝트 앱](project-apps.md)을 사용한다.
4. `npm run plugins` 후 `npm run plugins:list`로 소유자·의존성과 슬롯을 확인한다. 생성물도 커밋한다. `npm run check`, `node --test test/plugin-host.test.ts test/visuals.test.ts`, `npm run build`, `npm run build:mobile`을 실행하고 실제 답변과 초안 반영을 양쪽에서 확인한다.

### 비교 기준

- **Orca**의 대화 내 시각 자료·전체 화면·이미지 참조와 **T3 Code**의 이미지 미리보기·선택형 입력을 참고했다. Orbit은 임의 HTML 대신 검증한 데이터와 번들에 들어 있는 컴포넌트만 사용한다.
- **Pi Roam 1.11.0**의 `docs/names.md`, `docs/plugins.md`, `docs/writing-plugins.md`, `docs/ui-extension-points.md`와 `plugins/html-widgets`를 대조했다. 등록 위치, 데이터 계약, 구현, 활성화 순서와 수명 주기를 구분한다. 저장되는 작업물은 Thing/Kind, 설치 가능한 기능은 프로젝트 앱, 답변 한 건의 표시는 `visual`이다. Pi Roam의 외부 코드 플러그인 설치나 임의 HTML 위젯을 지원한다는 뜻은 아니다. Orbit의 [HTML 앱](app-platform.md)은 별도 격리·승인 경로를 사용한다.
