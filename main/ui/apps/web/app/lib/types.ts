/** 公开接口返回的数据形状。来自 `contracts/openapi.yaml` 生成的类型，别在这里重复声明字段。 */
import type { components } from "@dx-hub/api-client";

type Schemas = components["schemas"];

export type Tag = Schemas["PublicTag"];
export type Category = Schemas["PublicCategory"];
export type Skill = Schemas["PublicSkill"];

export type Profile = Schemas["PublicProfile"];

export type HomeData = Schemas["PublicHome"];

export type Resume = Schemas["PublicResume"];

export type WorkSummary = Schemas["PublicWorkSummary"];
export type WorkDetail = Schemas["PublicWorkDetail"];

export type PostSummary = Schemas["PublicPostSummary"];
export type PostDetail = Schemas["PublicPostDetail"];
