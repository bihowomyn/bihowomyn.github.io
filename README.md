# 비호(庇護) · 페미사이드 사법감시 아카이브

비혼호남여성모임 비호 (@biho_womyn) 공식 사업용 홈페이지이자, 페미사이드·여성폭력 가해자 사건을 사건별로 추적하는 공개 기록 사이트입니다.

- 주소: https://buhtigrof.github.io/
- 공식 계정: [@biho_womyn](https://x.com/biho_womyn)
- 이메일: biho240816@gmail.com
- 성격: 정적 사이트(HTML/CSS/JS) — GitHub Pages (`main` 브랜치 `/`) 자동 게시, 서버·빌드 과정 없음

## 폴더 구조

```
.
├── index.html        # 페이지 뼈대(소개·활동·아카이브·연락처)
├── styles.css        # 디자인·반응형 스타일
├── app.js            # 사건 데이터 렌더링·검색·단계 필터·현황 집계
├── data/
│   └── cases.json    # ★ 사건 데이터 (새 사건은 여기에만 추가)
├── favicon.svg
└── README.md
```

## 새 사건 추가하는 방법

`data/cases.json`의 `"cases": [ ... ]` 배열에 아래 형식의 객체 하나를 추가하고 저장한 뒤 `main` 브랜치에 push하면 사이트에 바로 반영됩니다. (`meta.updatedAt`·`updatedText`도 함께 갱신)

```json
{
  "id": "english-slug-id",
  "title": "사건명 (예: 대전 도안동 강도살인 범죄)",
  "incidentDate": "2026-12-01",
  "incidentDateText": "2026. 12. 1.(화)",
  "phase": "investigation",
  "phaseLabel": "수사중",
  "stageLabel": "공소청 송치 · 기소 대기",
  "location": "대전 서구 도안동",
  "charges": "강도살인 · 특수체포감금",
  "disclosure": {
    "status": "공개",
    "date": "2026-12-08",
    "dateText": "2026. 12. 8.(화)",
    "note": "전날(12. 7.) 신상정보공개심의위원회 의결 · 대전경찰청 누리집 게시(2027. 1. 7.까지 30일간)"
  },
  "suspect": { "role": "피의자", "name": "지성오", "descriptor": "한국남성", "age": "32" },
  "summary": ["사건요약 불릿 1", "사건요약 불릿 2"],
  "timeline": [
    { "label": "피의자 구속", "date": "2026-12-03", "dateText": "2026. 12. 03.(목)", "state": "done", "note": "대전지방법원 구속영장 발부" },
    { "label": "피의자 송치", "date": "2026-12-10", "dateText": "2026. 12. 10.(목)", "state": "done", "note": "강도살인·특수체포감금 혐의 · 대전지방공소청 구속 송치" },
    { "label": "피고인 기소", "date": null, "dateText": "미정", "state": "pending", "stateText": "기소 대기", "note": "공개 보도로 확인된 기소 발표 없음" },
    { "label": "피고인 1심 1차 공판", "date": null, "dateText": "미정", "state": "pending", "stateText": "공판 예정", "note": "기소 후 법원의 기일 지정 예정" }
  ],
  "sources": [
    { "outlet": "연합뉴스", "date": "2026. 12. 10.", "title": "기사 제목", "url": "https://..." }
  ],
  "verifiedAt": "2026-12-22",
  "verifiedText": "2026. 12. 22."
}
```

### 입력 규칙

- **phase**: `investigation`(수사중 — 입건·구속·송치) / `trial`(재판중 — 기소·공판) / `sentenced`(선고 — 선고·확정)
- **호칭**: 기소 전에는 `피의자`, 기소 후에는 `피고인` (`suspect.role`과 타임라인 라벨에 일괄 적용)
- **날짜**: 공개된 수사기관 발표·보도로 확인된 날짜만 넣습니다. 확인되지 않은 단계는 `date: null`, `state: "pending"`, `dateText: "미정"`으로 두고 `stateText`에 `기소 대기`·`공판 예정`처럼 명확히 표기합니다. 날짜를 추측해 넣지 않습니다.
- **성평등 표기**: `여고생`·`여중생` 대신 `고등학생 여성`·`중학생 여성`처럼 씁니다.
- **신상공개**: 공개된 경우 `disclosure.status: "공개"`와 날짜·게시 기간을 적고, 확인되지 않았으면 `status: "확인 중"`으로 둡니다.
- **개인정보**: 운영자 등 사적 개인의 이름·주소·전화번호·개인 계정은 넣지 않습니다. 공식 계정 `@biho_womyn`과 `biho240816@gmail.com`만 표기합니다. 피해자의 신상도 공개하지 않습니다.
- **정렬**: `incidentDate` 최신순으로 자동 정렬되므로 배열 순서는 상관없습니다.

## 로컬에서 미리 보기

```bash
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000/ 열기
```

## GitHub Pages

- 저장소: `buHtiGrof/buhtigrof.github.io` (Public)
- 게시 설정: `main` 브랜치 `/` (root), `.nojekyll` 포함
- `main`에 push하면 1~2분 안에 https://buhtigrof.github.io/ 에 반영됩니다.

## 면책 문구

본 사이트는 공개된 수사기관 발표와 언론 보도를 바탕으로 정리한 사법감시 기록입니다. 신상 공개는 수사 단계의 결정이며 유죄 확정을 뜻하지 않습니다. 판결이 확정되기 전까지 피의자·피고인은 무죄로 추정됩니다. 피해자의 신상은 공개하지 않습니다.
