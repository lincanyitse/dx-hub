import type { components, paths } from './schema'

type S = components['schemas']

export type { components, paths }

export type AdminUser = S['AdminUser']
export type CurrentUser = S['CurrentUser']
export type LayoutPreference = S['LayoutPreference']
export type MenuNode = S['MenuNode']
export type MenuTree = S['MenuTree']
export type NavigationTree = S['NavigationTree']
export type PermissionCode = S['PermissionCode']
export type Permission = S['Permission']
export type MediaAsset = S['MediaAsset']
export type MediaAssetList = S['MediaAssetList']
export type MediaDetail = S['MediaDetail']
export type MediaReference = S['MediaReference']
export type StorageSettingsOut = S['StorageSettingsOut']
export type StorageSettingsInput = S['StorageSettingsInput']
export type StorageTestResult = S['StorageTestResult']
export type DashboardSummary = S['DashboardSummary']
export type InitStatus = S['InitStatus']
export type InitRequest = S['InitRequest']
export type SiteBuildStatus = S['SiteBuildStatus']
export type SiteBuilderSettings = S['SiteBuilderSettings']
export type SiteBuilderSettingsInput = S['SiteBuilderSettingsInput']
export type SiteBuildRun = S['SiteBuildRun']
export type SiteBuildRunList = S['SiteBuildRunList']
export type BackupFile = S['BackupFile']
export type BackupCounts = S['BackupCounts']
export type BackupRestoreResult = S['BackupRestoreResult']
export type RoleRef = S['RoleRef']

export type Tag = S['Tag']
export type Category = S['Category']

export type WorkList = S['WorkList']
export type WorkSummary = S['WorkSummary']
export type WorkDetail = S['WorkDetail']
export type WorkGalleryItem = S['WorkGalleryItem']
export type WorkInput = S['WorkInput']
export type WorkCreate = S['WorkCreate']
export type WorkUpdate = S['WorkUpdate']
export type ContentStatus = S['ContentStatus']
export type WorkStatus = NonNullable<paths['/api/admin/works']['get']['parameters']['query']>['status']

export type PostList = S['PostList']
export type PostSeriesOut = S['PostSeriesOut']
export type PostSeriesInput = S['PostSeriesInput']
export type PostSeriesUpdate = S['PostSeriesUpdate']
export type PublicSeriesDetail = S['PublicSeriesDetail']
export type SeriesRef = S['SeriesRef']
export type PostSummary = S['PostSummary']
export type PostDetail = S['PostDetail']
export type PostInput = S['PostInput']
export type PostCreate = S['PostCreate']
export type PostUpdate = S['PostUpdate']

export type InquiryList = S['InquiryList']
export type InquirySummary = S['InquirySummary']
export type InquiryDetail = S['InquiryDetail']
export type InquiryNote = S['InquiryNote']
export type InquiryUpdate = S['InquiryUpdate']
export type InquiryStatus = S['InquiryStatus']
export type InquiryCounts = S['InquiryCounts']

export type ResumeSummary = S['ResumeSummary']
export type ResumeDetail = S['ResumeDetail']
export type ResumeInput = S['ResumeInput']
export type ResumeCreate = S['ResumeCreate']
export type ResumeUpdate = S['ResumeUpdate']
export type ResumeContent = S['ResumeContent']
export type ResumeExperience = S['ResumeExperience']
export type ResumeEducation = S['ResumeEducation']
export type ResumeLanguage = S['ResumeLanguage']

export type UserList = S['UserList']
export type UserSummary = S['UserSummary']
export type UserDetail = S['UserDetail']
export type UserCreate = S['UserCreate']
export type UserUpdate = S['UserUpdate']

export type RoleSummary = S['RoleSummary']
export type RoleDetail = S['RoleDetail']
export type RoleInput = S['RoleInput']

export type MenuInput = S['MenuInput']
export type MenuType = S['MenuType']

export type DictType = S['DictType']
export type DictTypeInput = S['DictTypeInput']
export type DictItem = S['DictItem']
export type DictItemInput = S['DictItemInput']
export type SystemVar = S['SystemVar']
export type SystemVarCreate = S['SystemVarCreate']
export type SystemVarUpdate = S['SystemVarUpdate']
export type SystemVarList = S['SystemVarList']
export type SystemVarValueType = S['SystemVarValueType']
export type PublicSystemVar = S['PublicSystemVar']
export type PublicSystemVars = S['PublicSystemVars']
export type PublicSiteInfo = S['PublicSiteInfo']
export type PageViewCreate = S['PageViewCreate']
export type DashboardViews = S['DashboardViews']
export type TopContent = S['TopContent']
export type DailyViews = S['DailyViews']
export type PublicDicts = S['PublicDicts']

export type OperationLog = S['OperationLog']
export type OperationLogList = S['OperationLogList']
export type LogAction = S['LogAction']
export type EntityStatus = S['EntityStatus']
export type PostImportRequest = S['PostImportRequest']
export type PostImportResult = S['PostImportResult']
export type PostBatchUpdateItem = S['PostBatchUpdateItem']
export type PostBatchUpdateRequest = S['PostBatchUpdateRequest']
export type PostBatchUpdateResult = S['PostBatchUpdateResult']
export type SectionConfig = S['SectionConfig']
export type PageKey = 'home' | 'blog'
export type LayoutType = 'list' | 'grid' | 'hero' | 'nav_cards' | 'post_timeline'
export type TargetType = 'post' | 'work' | 'series'
export type PageTemplateInput = S['PageTemplateInput']
export type PageTemplateUpdate = S['PageTemplateUpdate']
export type PageTemplateOut = S['PageTemplateOut']
export type PageTemplateListOut = S['PageTemplateListOut']
export type PageColumnInput = S['PageColumnInput']
export type PageColumnUpdate = S['PageColumnUpdate']
export type PageColumnOut = S['PageColumnOut']
export type PageColumnListOut = S['PageColumnListOut']
export type ColumnItemAddRequest = S['ColumnItemAddRequest']
export type ColumnItemUpdate = S['ColumnItemUpdate']
export type ColumnItemOut = S['ColumnItemOut']
export type ColumnItemListOut = S['ColumnItemListOut']
export type RemovedCountOut = S['RemovedCountOut']
export type SiteNavItemInput = S['SiteNavItemInput']
export type SiteNavItemUpdate = S['SiteNavItemUpdate']
export type SiteNavItemOut = S['SiteNavItemOut']
export type SiteNavItemListOut = S['SiteNavItemListOut']
export type PublicNavItem = S['PublicNavItem']
export type PublicNavigationOut = S['PublicNavigationOut']
export type PublicTemplateBrief = S['PublicTemplateBrief']
export type PublicTemplateBriefList = S['PublicTemplateBriefList']
export type PublicSectionItem = S['PublicSectionItem']
export type PublicSectionOut = S['PublicSectionOut']
export type PublicPageLayoutOut = S['PublicPageLayoutOut']

export type LoginRequest = S['LoginRequest']
export type LoginResponse = S['LoginResponse']

/** `{ items: T[] }` 形状（无分页的清单接口）。 */
export type ItemList<T> = { items: T[] }
export type TagList = ItemList<Tag>
export type PermissionList = ItemList<Permission>
export type CategoryList = ItemList<Category>
export type RoleSummaryList = ItemList<RoleSummary>
export type ResumeSummaryList = ItemList<ResumeSummary>
export type DictTypeListFixture = ItemList<DictType>
export type DictItemListFixture = ItemList<DictItem>

export type PublicWorkDetail = S['PublicWorkDetail']
export type PublicPostDetail = S['PublicPostDetail']
export type PublicResume = S['PublicResume']
export type Neighbor = S['Neighbor']
export type InquiryCreate = S['InquiryCreate']
export type InquiryCreated = S['InquiryCreated']

export type Paginated<T> = {
  items: T[]
  total: number
  page: number
  size: number
}
