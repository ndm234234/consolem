// Пишет pnpm gen: операции, которые консоль выполняет для своей страницы подсистемы (x-bridge)
export interface BridgeOp {
  level: "read" | "act" | "draft";
  method: string;
  path: string;
  pathParams: string[];
  query: string[];
  body: boolean;
}
export const BRIDGE_OPS: ReadonlyMap<string, BridgeOp> = new Map(Object.entries<BridgeOp>({
  "getReference": {
    "level": "read",
    "method": "GET",
    "path": "/reference",
    "pathParams": [],
    "query": [],
    "body": false
  },
  "listOperations": {
    "level": "read",
    "method": "GET",
    "path": "/operations",
    "pathParams": [],
    "query": [
      "limit",
      "cursor"
    ],
    "body": false
  },
  "createOperation": {
    "level": "draft",
    "method": "POST",
    "path": "/operations",
    "pathParams": [],
    "query": [
      "autoRules"
    ],
    "body": true
  },
  "getOperation": {
    "level": "read",
    "method": "GET",
    "path": "/operations/{operationId}",
    "pathParams": [
      "operationId"
    ],
    "query": [],
    "body": false
  },
  "cancelOperation": {
    "level": "act",
    "method": "POST",
    "path": "/operations/{operationId}/cancel",
    "pathParams": [
      "operationId"
    ],
    "query": [],
    "body": false
  },
  "getDiscovery": {
    "level": "read",
    "method": "GET",
    "path": "/units/{uid}/discovery",
    "pathParams": [
      "uid"
    ],
    "query": [
      "limit",
      "cursor"
    ],
    "body": false
  },
  "startDiscovery": {
    "level": "act",
    "method": "POST",
    "path": "/units/{uid}/discovery",
    "pathParams": [
      "uid"
    ],
    "query": [],
    "body": true
  },
  "stopDiscovery": {
    "level": "act",
    "method": "DELETE",
    "path": "/units/{uid}/discovery",
    "pathParams": [
      "uid"
    ],
    "query": [],
    "body": false
  },
  "listRules": {
    "level": "read",
    "method": "GET",
    "path": "/rules",
    "pathParams": [],
    "query": [],
    "body": false
  },
  "getRule": {
    "level": "read",
    "method": "GET",
    "path": "/rules/{ruleId}",
    "pathParams": [
      "ruleId"
    ],
    "query": [],
    "body": false
  },
  "listSchedules": {
    "level": "read",
    "method": "GET",
    "path": "/schedules",
    "pathParams": [],
    "query": [],
    "body": false
  },
  "getSchedule": {
    "level": "read",
    "method": "GET",
    "path": "/schedules/{scheduleId}",
    "pathParams": [
      "scheduleId"
    ],
    "query": [],
    "body": false
  },
  "getModes": {
    "level": "read",
    "method": "GET",
    "path": "/modes",
    "pathParams": [],
    "query": [],
    "body": false
  },
  "getModeCurrent": {
    "level": "read",
    "method": "GET",
    "path": "/modes/current",
    "pathParams": [],
    "query": [],
    "body": false
  },
  "listLicenses": {
    "level": "read",
    "method": "GET",
    "path": "/licenses",
    "pathParams": [],
    "query": [
      "domainId"
    ],
    "body": false
  },
  "listJournal": {
    "level": "read",
    "method": "GET",
    "path": "/journal",
    "pathParams": [],
    "query": [
      "category",
      "deviceId",
      "from",
      "to",
      "source",
      "q",
      "level",
      "levelNot",
      "kind",
      "kindNot",
      "actor",
      "actorNot",
      "categoryNot",
      "deviceIdNot",
      "deviceMatch",
      "serverId",
      "domainId",
      "hideDetailedRequests",
      "around",
      "limit",
      "cursor"
    ],
    "body": false
  },
  "listJournalFacets": {
    "level": "read",
    "method": "GET",
    "path": "/journal/facets",
    "pathParams": [],
    "query": [
      "category",
      "deviceId",
      "from",
      "to",
      "source",
      "q",
      "level",
      "levelNot",
      "kind",
      "kindNot",
      "actor",
      "actorNot",
      "categoryNot",
      "deviceIdNot",
      "deviceMatch",
      "serverId",
      "domainId",
      "hideDetailedRequests",
      "facetLimit"
    ],
    "body": false
  },
  "listJournalKinds": {
    "level": "read",
    "method": "GET",
    "path": "/journal/kinds",
    "pathParams": [],
    "query": [],
    "body": false
  },
  "uploadFile": {
    "level": "act",
    "method": "POST",
    "path": "/files",
    "pathParams": [],
    "query": [
      "name"
    ],
    "body": true
  },
  "getFileLink": {
    "level": "read",
    "method": "GET",
    "path": "/files/{fileId}/link",
    "pathParams": [
      "fileId"
    ],
    "query": [],
    "body": false
  },
  "deleteObjects": {
    "level": "draft",
    "method": "POST",
    "path": "/objects/delete",
    "pathParams": [],
    "query": [],
    "body": true
  },
  "getTreeChildren": {
    "level": "read",
    "method": "GET",
    "path": "/tree/children",
    "pathParams": [],
    "query": [
      "layout",
      "parentId",
      "limit",
      "cursor"
    ],
    "body": false
  },
  "getTreePaths": {
    "level": "read",
    "method": "GET",
    "path": "/tree/paths",
    "pathParams": [],
    "query": [
      "layout",
      "ids"
    ],
    "body": false
  },
  "getScenarios": {
    "level": "read",
    "method": "GET",
    "path": "/units/{uid}/scenarios",
    "pathParams": [
      "uid"
    ],
    "query": [],
    "body": false
  },
  "getScenariosStatus": {
    "level": "read",
    "method": "GET",
    "path": "/units/{uid}/scenarios/status",
    "pathParams": [
      "uid"
    ],
    "query": [],
    "body": false
  },
  "listRelays": {
    "level": "read",
    "method": "GET",
    "path": "/units/{uid}/relays",
    "pathParams": [
      "uid"
    ],
    "query": [],
    "body": false
  },
  "getRelay": {
    "level": "read",
    "method": "GET",
    "path": "/units/{uid}/relays/{name}",
    "pathParams": [
      "uid",
      "name"
    ],
    "query": [],
    "body": false
  },
  "listKinds": {
    "level": "read",
    "method": "GET",
    "path": "/kinds",
    "pathParams": [],
    "query": [],
    "body": false
  },
  "getKind": {
    "level": "read",
    "method": "GET",
    "path": "/kinds/{kind}",
    "pathParams": [
      "kind"
    ],
    "query": [],
    "body": false
  },
  "runKindAction": {
    "level": "act",
    "method": "POST",
    "path": "/kinds/{kind}/actions/{action}",
    "pathParams": [
      "kind",
      "action"
    ],
    "query": [],
    "body": true
  },
  "listUnits": {
    "level": "read",
    "method": "GET",
    "path": "/units",
    "pathParams": [],
    "query": [
      "limit",
      "cursor",
      "q",
      "fields",
      "kind",
      "implements",
      "status",
      "domainId",
      "parentId",
      "archiveId",
      "serverId",
      "folderId",
      "ref",
      "ids",
      "noFolder",
      "noRecord",
      "noArchive",
      "noDetector"
    ],
    "body": false
  },
  "createUnits": {
    "level": "draft",
    "method": "POST",
    "path": "/units",
    "pathParams": [],
    "query": [
      "autoRules"
    ],
    "body": true
  },
  "getUnit": {
    "level": "read",
    "method": "GET",
    "path": "/units/{uid}",
    "pathParams": [
      "uid"
    ],
    "query": [],
    "body": false
  },
  "patchUnit": {
    "level": "draft",
    "method": "PATCH",
    "path": "/units/{uid}",
    "pathParams": [
      "uid"
    ],
    "query": [
      "autoRules"
    ],
    "body": true
  },
  "deleteUnit": {
    "level": "draft",
    "method": "DELETE",
    "path": "/units/{uid}",
    "pathParams": [
      "uid"
    ],
    "query": [
      "moveTo",
      "options"
    ],
    "body": false
  },
  "moveUnit": {
    "level": "draft",
    "method": "POST",
    "path": "/units/{uid}/move",
    "pathParams": [
      "uid"
    ],
    "query": [],
    "body": true
  },
  "runUnitAction": {
    "level": "act",
    "method": "POST",
    "path": "/units/{uid}/actions/{action}",
    "pathParams": [
      "uid",
      "action"
    ],
    "query": [],
    "body": true
  },
  "listUnitPosRaw": {
    "level": "read",
    "method": "GET",
    "path": "/units/{uid}/pos/raw",
    "pathParams": [
      "uid"
    ],
    "query": [
      "limit"
    ],
    "body": false
  },
  "getCreatable": {
    "level": "read",
    "method": "GET",
    "path": "/units/{uid}/creatable",
    "pathParams": [
      "uid"
    ],
    "query": [],
    "body": false
  },
  "getUnitSchema": {
    "level": "read",
    "method": "GET",
    "path": "/units/{uid}/schema",
    "pathParams": [
      "uid"
    ],
    "query": [],
    "body": false
  },
  "validateUnits": {
    "level": "read",
    "method": "POST",
    "path": "/units/validate",
    "pathParams": [],
    "query": [],
    "body": true
  }
}));
