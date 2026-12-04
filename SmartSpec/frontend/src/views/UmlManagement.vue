<template>
  <div class="uml-management-view">
    <div class="uml-content">
      <!-- Header với Actions -->
      <div class="content-header">
        <div class="header-left">
          <h2>Quản lý sơ đồ UML</h2>
          <p class="subtitle">Quản lý và trực quan hoá các sơ đồ hệ thống</p>
        </div>
        <div class="header-actions">
          <button class="btn-secondary" @click="refreshDiagrams">
            <span class="material-symbols-outlined">refresh</span>
            Làm mới
          </button>
          <button class="btn-primary" @click="generateNewDiagram">
            <span class="material-symbols-outlined">auto_awesome</span>
            Sinh sơ đồ
          </button>
          <button
            class="btn-secondary"
            :disabled="buildingFromUsecases"
            title="Dựng sơ đồ use case từ các use case và tác nhân của phiên bản này (không dùng AI)"
            @click="openManualEditor"
          >
            <span class="material-symbols-outlined">draw</span>
            {{ buildingFromUsecases ? 'Đang dựng…' : 'Dựng từ use case' }}
          </button>
        </div>
      </div>

      <!-- Loading State -->
      <div v-if="loading" class="loading-state">
        <div class="loading-spinner"></div>
        <p>Đang tải sơ đồ...</p>
      </div>

      <!-- Diagrams Display - 3 loại diagram trên 3 hàng -->
      <div v-else class="diagrams-display">
        <!-- Use Case Diagrams Section -->
        <div class="diagram-section">
          <div class="section-header">
            <div class="section-title">
              <h3>Sơ đồ use case</h3>
              <span class="diagram-count">({{ usecaseDiagrams.length }})</span>
            </div>
            <div class="section-controls">
              <div class="search-box">
                <span class="material-symbols-outlined search-icon">search</span>
                <input
                  v-model="searchFilters.usecase"
                  type="text"
                  placeholder="Tìm sơ đồ use case..."
                  class="search-input"
                />
              </div>
              <div class="filter-controls">
                <div class="filter-dropdown">
                  <button 
                    class="filter-icon-btn" 
                    @click.stop="toggleSortDropdown('usecase')"
                    :title="getSortLabel(globalSortFilter)"
                  >
                    <span class="material-symbols-outlined">sort</span>
                  </button>
                  <div 
                    v-if="activeSortDropdown === 'usecase'" 
                    class="filter-dropdown-menu"
                    @click.stop
                  >
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'name' }"
                      @click="setSortFilter('name')"
                    >
                      <span class="material-symbols-outlined">text_fields</span>
                      Sắp xếp theo tên
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'date' }"
                      @click="setSortFilter('date')"
                    >
                      <span class="material-symbols-outlined">schedule</span>
                      Sắp xếp theo ngày
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'created' }"
                      @click="setSortFilter('created')"
                    >
                      <span class="material-symbols-outlined">calendar_today</span>
                      Sắp xếp theo ngày tạo
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'actors' }"
                      @click="setSortFilter('actors')"
                    >
                      <span class="material-symbols-outlined">person</span>
                      Sắp xếp theo tác nhân
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'usecases' }"
                      @click="setSortFilter('usecases')"
                    >
                      <span class="material-symbols-outlined">task</span>
                      Sắp xếp theo use case
                    </button>
                  </div>
                </div>
                <div class="filter-dropdown">
                  <button 
                    class="filter-icon-btn" 
                    @click.stop="toggleLangDropdown('usecase')"
                    :title="getLangLabel(languageFilters.usecase)"
                  >
                    <span class="material-symbols-outlined">language</span>
                  </button>
                  <div 
                    v-if="activeLangDropdown === 'usecase'" 
                    class="filter-dropdown-menu"
                    @click.stop
                  >
                    <button 
                      class="filter-option" 
                      :class="{ active: languageFilters.usecase === 'all' }"
                      @click="setLangFilter('usecase', 'all')"
                    >
                      <span class="material-symbols-outlined">public</span>
                      Tất cả ngôn ngữ
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: languageFilters.usecase === 'en-US' }"
                      @click="setLangFilter('usecase', 'en-US')"
                    >
                      <span class="material-symbols-outlined">flag</span>
                      Tiếng Anh
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: languageFilters.usecase === 'vi-VN' }"
                      @click="setLangFilter('usecase', 'vi-VN')"
                    >
                      <span class="material-symbols-outlined">flag</span>
                      Tiếng Việt
                    </button>
                  </div>
                </div>
                <button 
                  class="btn-refresh-section" 
                  @click="refreshDiagramsByType('usecase')"
                  :disabled="refreshingDiagrams.usecase"
                  title="Làm mới sơ đồ use case"
                >
                  <span 
                    v-if="refreshingDiagrams.usecase" 
                    class="loading-spinner-small"
                  ></span>
                  <span 
                    v-else 
                    class="material-symbols-outlined"
                  >refresh</span>
                </button>
                <button 
                  class="btn-generate-section" 
                  @click="generateSpecificDiagram('usecase')"
                  title="Sinh sơ đồ use case"
                >
                  <span class="material-symbols-outlined">auto_awesome</span>
                  Sinh
                </button>
              </div>
            </div>
          </div>

          <div class="diagrams-scroll-container-wrapper">
            <!-- Scroll Arrow Left -->
            <button 
              v-if="scrollStates.usecase.canScrollLeft"
              class="scroll-arrow scroll-arrow-left" 
              @click="scrollDiagrams('usecase', 'left')"
            >
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            
            <div class="diagrams-scroll-container" ref="usecaseScrollContainer">
              <div class="diagrams-scroll-content" ref="usecaseScrollContent">

                <div
                  v-for="diagram in filteredUsecaseDiagrams"
                  :key="diagram.id || diagram._id"
                  class="diagram-card"
                  @click="editDiagram(diagram)"
                >
                  <div class="diagram-preview">
                    <img
                      v-if="diagram.previewImage"
                      :src="diagram.previewImage"
                      :alt="diagram.name || 'Use Case Diagram'"
                      class="preview-image"
                      @load="onPreviewImageLoad"
                      @error="onPreviewImageError(diagram, $event)"
                    />
                    <div v-else class="generating-preview">
                      <div class="loading-spinner-small"></div>
                      <span>Đang tạo bản xem trước...</span>
                    </div>
                    <!-- Luôn render renderer để có thể export, ẩn khi đã có previewImage -->
                    <div class="preview-generator" :class="{ 'hidden-renderer': diagram.previewImage }">
                      <UCDRenderer
                        :ref="`previewGenerator_${diagram.id || diagram._id}`"
                        :diagram-data="diagram"
                        :preview-mode="true"
                        :auto-generate-preview="!diagram.previewImage"
                        :optimize-for-preview="true"
                        @preview-generated="handlePreviewGenerated(diagram, $event)"
                        class="hidden-renderer"
                      />
                    </div>

                    <div class="diagram-overlay">
                      <div class="export-dropdown">
                        <button
                          class="btn-icon export-toggle"
                          @click.stop="toggleExportDropdown(diagram)"
                          title="Xuất"
                        >
                          <span class="material-symbols-outlined">download</span>
                        </button>
                        <div
                          v-if="activeExportDropdown === (diagram.id || diagram._id)"
                          class="export-options"
                        >
                          <button class="export-option" @click.stop="exportDiagramAsPNG(diagram)">
                            <span class="material-symbols-outlined">image</span>
                            Xuất PNG
                          </button>
                          <button class="export-option" @click.stop="exportDiagramAsSVG(diagram)">
                            <span class="material-symbols-outlined">code</span>
                            Xuất SVG
                          </button>
                        </div>
                      </div>
                      <button
                        class="btn-icon danger"
                        @click.stop="deleteDiagram(diagram.id || diagram._id, $event)"
                        title="Xoá"
                      >
                        <span class="material-symbols-outlined">delete</span>
                      </button>
                    </div>
                  </div>
                  <div class="diagram-info">
                    <h4>{{ getSafeValue(diagram.name, 'Sơ đồ chưa đặt tên') }}</h4>
                    <p class="diagram-description">
                      {{ getSafeValue(diagram.description, 'Chưa có mô tả') }}
                    </p>
                    <div class="diagram-meta">
                      <span class="meta-item">
                        <span class="material-symbols-outlined">language</span>
                        {{ getLanguageCode(diagram.lang) }}
                      </span>
                      <span class="meta-item diagram-type-badge type-usecase"> Use case </span>
                    </div>
                    <div class="diagram-stats">
                      <span class="stat-badge">
                        <span class="material-symbols-outlined">person</span>
                        {{ getSafeArrayLength(diagram.actors) }}
                      </span>
                      <span class="stat-badge">
                        <span class="material-symbols-outlined">task</span>
                        {{ getSafeArrayLength(diagram.usecases) }}
                      </span>
                      <span class="stat-badge">
                        <span class="material-symbols-outlined">link</span>
                        {{ getRelationshipCount(diagram) }}
                      </span>
                    </div>
                  </div>
                </div>

                <!-- Empty State for Use Case Diagrams -->
                <div v-if="filteredUsecaseDiagrams.length === 0" class="empty-section">
                  <div class="empty-icon">
                    <span class="material-symbols-outlined">account_tree</span>
                  </div>
                  <h4>Chưa có sơ đồ use case</h4>
                  <p>Sinh sơ đồ use case đầu tiên để trực quan hoá yêu cầu hệ thống.</p>
                  <button class="btn-primary small" @click="generateSpecificDiagram('usecase')">
                    <span class="material-symbols-outlined">auto_awesome</span>
                    Sinh sơ đồ use case
                  </button>
                </div>
              </div>
            </div>
            
            <!-- Scroll Arrow Right -->
            <button 
              v-if="scrollStates.usecase.canScrollRight"
              class="scroll-arrow scroll-arrow-right" 
              @click="scrollDiagrams('usecase', 'right')"
            >
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
        </div>

        <!-- Activity Diagrams Section -->
        <div class="diagram-section">
          <div class="section-header">
            <div class="section-title">
              <h3>Sơ đồ hoạt động</h3>
              <span class="diagram-count">({{ activityDiagrams.length }})</span>
            </div>
            <div class="section-controls">
              <div class="search-box">
                <span class="material-symbols-outlined search-icon">search</span>
                <input
                  v-model="searchFilters.activity"
                  type="text"
                  placeholder="Tìm sơ đồ hoạt động..."
                  class="search-input"
                />
              </div>
              <div class="filter-controls">
                <div class="filter-dropdown">
                  <button 
                    class="filter-icon-btn" 
                    @click.stop="toggleSortDropdown('activity')"
                    :title="getSortLabel(globalSortFilter)"
                  >
                    <span class="material-symbols-outlined">sort</span>
                  </button>
                  <div 
                    v-if="activeSortDropdown === 'activity'" 
                    class="filter-dropdown-menu"
                    @click.stop
                  >
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'name' }"
                      @click="setSortFilter('name')"
                    >
                      <span class="material-symbols-outlined">text_fields</span>
                      Sắp xếp theo tên
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'date' }"
                      @click="setSortFilter('date')"
                    >
                      <span class="material-symbols-outlined">schedule</span>
                      Sắp xếp theo ngày
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'created' }"
                      @click="setSortFilter('created')"
                    >
                      <span class="material-symbols-outlined">calendar_today</span>
                      Sắp xếp theo ngày tạo
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'nodes' }"
                      @click="setSortFilter('nodes')"
                    >
                      <span class="material-symbols-outlined">play_arrow</span>
                      Sắp xếp theo số nút
                    </button>
                  </div>
                </div>
                <div class="filter-dropdown">
                  <button 
                    class="filter-icon-btn" 
                    @click.stop="toggleLangDropdown('activity')"
                    :title="getLangLabel(languageFilters.activity)"
                  >
                    <span class="material-symbols-outlined">language</span>
                  </button>
                  <div 
                    v-if="activeLangDropdown === 'activity'" 
                    class="filter-dropdown-menu"
                    @click.stop
                  >
                    <button 
                      class="filter-option" 
                      :class="{ active: languageFilters.activity === 'all' }"
                      @click="setLangFilter('activity', 'all')"
                    >
                      <span class="material-symbols-outlined">public</span>
                      Tất cả ngôn ngữ
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: languageFilters.activity === 'en-US' }"
                      @click="setLangFilter('activity', 'en-US')"
                    >
                      <span class="material-symbols-outlined">flag</span>
                      Tiếng Anh
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: languageFilters.activity === 'vi-VN' }"
                      @click="setLangFilter('activity', 'vi-VN')"
                    >
                      <span class="material-symbols-outlined">flag</span>
                      Tiếng Việt
                    </button>
                  </div>
                </div>
                <button 
                  class="btn-refresh-section" 
                  @click="refreshDiagramsByType('activity')"
                  :disabled="refreshingDiagrams.activity"
                  title="Làm mới sơ đồ hoạt động"
                >
                  <span 
                    v-if="refreshingDiagrams.activity" 
                    class="loading-spinner-small"
                  ></span>
                  <span 
                    v-else 
                    class="material-symbols-outlined"
                  >refresh</span>
                </button>
                <button 
                  class="btn-generate-section" 
                  @click="generateSpecificDiagram('activity')"
                  title="Sinh sơ đồ hoạt động"
                >
                  <span class="material-symbols-outlined">auto_awesome</span>
                  Sinh
                </button>
              </div>
            </div>
          </div>

          <div class="diagrams-scroll-container-wrapper">
            <!-- Scroll Arrow Left -->
            <button 
              v-if="scrollStates.activity.canScrollLeft"
              class="scroll-arrow scroll-arrow-left" 
              @click="scrollDiagrams('activity', 'left')"
            >
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            
            <div class="diagrams-scroll-container" ref="activityScrollContainer">
              <div class="diagrams-scroll-content" ref="activityScrollContent">

                <div
                  v-for="diagram in filteredActivityDiagrams"
                  :key="diagram.id || diagram._id"
                  class="diagram-card"
                  @click="editDiagram(diagram)"
                >
                  <div class="diagram-preview">
                    <img
                      v-if="diagram.previewImage"
                      :src="diagram.previewImage"
                      :alt="diagram.name || 'Activity Diagram'"
                      class="preview-image"
                      @load="onPreviewImageLoad"
                      @error="onPreviewImageError(diagram, $event)"
                    />
                    <div v-else class="generating-preview">
                      <div class="loading-spinner-small"></div>
                      <span>Đang tạo bản xem trước...</span>
                    </div>
                    <!-- Luôn render renderer để có thể export, ẩn khi đã có previewImage -->
                    <div class="preview-generator" :class="{ 'hidden-renderer': diagram.previewImage }">
                      <ActivityDiagramRenderer
                        :ref="`previewGenerator_${diagram.id || diagram._id}`"
                        :diagram-data="diagram"
                        :preview-mode="true"
                        :auto-generate-preview="!diagram.previewImage"
                        :optimize-for-preview="true"
                        @preview-generated="handlePreviewGenerated(diagram, $event)"
                        class="hidden-renderer"
                      />
                    </div>

                    <div class="diagram-overlay">
                      <div class="export-dropdown">
                        <button
                          class="btn-icon export-toggle"
                          @click.stop="toggleExportDropdown(diagram)"
                          title="Xuất"
                        >
                          <span class="material-symbols-outlined">download</span>
                        </button>
                        <div
                          v-if="activeExportDropdown === (diagram.id || diagram._id)"
                          class="export-options"
                        >
                          <button class="export-option" @click.stop="exportDiagramAsPNG(diagram)">
                            <span class="material-symbols-outlined">image</span>
                            Xuất PNG
                          </button>
                          <button class="export-option" @click.stop="exportDiagramAsSVG(diagram)">
                            <span class="material-symbols-outlined">code</span>
                            Xuất SVG
                          </button>
                        </div>
                      </div>
                      <button
                        class="btn-icon danger"
                        @click.stop="deleteDiagram(diagram.id || diagram._id, $event)"
                        title="Xoá"
                      >
                        <span class="material-symbols-outlined">delete</span>
                      </button>
                    </div>
                  </div>
                  <div class="diagram-info">
                    <h4>{{ getSafeValue(diagram.name, 'Sơ đồ chưa đặt tên') }}</h4>
                    <p class="diagram-description">
                      {{ getSafeValue(diagram.description, 'Chưa có mô tả') }}
                    </p>
                    <div class="diagram-meta">
                      <span class="meta-item">
                        <span class="material-symbols-outlined">language</span>
                        {{ getLanguageCode(diagram.lang) }}
                      </span>
                      <span class="meta-item diagram-type-badge type-activity"> Hoạt động </span>
                    </div>
                    <div class="diagram-stats">
                      <span class="stat-badge">
                        <span class="material-symbols-outlined">play_arrow</span>
                        {{ getSafeArrayLength(diagram.nodes) }}
                      </span>
                      <span class="stat-badge">
                        <span class="material-symbols-outlined">link</span>
                        {{ getRelationshipCount(diagram) }}
                      </span>
                    </div>
                  </div>
                </div>

                <!-- Empty State for Activity Diagrams -->
                <div v-if="filteredActivityDiagrams.length === 0" class="empty-section">
                  <div class="empty-icon">
                    <span class="material-symbols-outlined">play_arrow</span>
                  </div>
                  <h4>Chưa có sơ đồ hoạt động</h4>
                  <p>Sinh sơ đồ hoạt động để trực quan hoá quy trình.</p>
                  <button class="btn-primary small" @click="generateSpecificDiagram('activity')">
                    <span class="material-symbols-outlined">auto_awesome</span>
                    Sinh sơ đồ hoạt động
                  </button>
                </div>
              </div>
            </div>
            
            <!-- Scroll Arrow Right -->
            <button 
              v-if="scrollStates.activity.canScrollRight"
              class="scroll-arrow scroll-arrow-right" 
              @click="scrollDiagrams('activity', 'right')"
            >
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
        </div>

        <!-- Sequence Diagrams Section -->
        <div class="diagram-section">
          <div class="section-header">
            <div class="section-title">
              <h3>Sơ đồ tuần tự</h3>
              <span class="diagram-count">({{ sequenceDiagrams.length }})</span>
            </div>
            <div class="section-controls">
              <div class="search-box">
                <span class="material-symbols-outlined search-icon">search</span>
                <input
                  v-model="searchFilters.sequence"
                  type="text"
                  placeholder="Tìm sơ đồ tuần tự..."
                  class="search-input"
                />
              </div>
              <div class="filter-controls">
                <div class="filter-dropdown">
                  <button 
                    class="filter-icon-btn" 
                    @click.stop="toggleSortDropdown('sequence')"
                    :title="getSortLabel(globalSortFilter)"
                  >
                    <span class="material-symbols-outlined">sort</span>
                  </button>
                  <div 
                    v-if="activeSortDropdown === 'sequence'" 
                    class="filter-dropdown-menu"
                    @click.stop
                  >
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'name' }"
                      @click="setSortFilter('name')"
                    >
                      <span class="material-symbols-outlined">text_fields</span>
                      Sắp xếp theo tên
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'date' }"
                      @click="setSortFilter('date')"
                    >
                      <span class="material-symbols-outlined">schedule</span>
                      Sắp xếp theo ngày
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'created' }"
                      @click="setSortFilter('created')"
                    >
                      <span class="material-symbols-outlined">calendar_today</span>
                      Sắp xếp theo ngày tạo
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: globalSortFilter === 'lifelines' }"
                      @click="setSortFilter('lifelines')"
                    >
                      <span class="material-symbols-outlined">timeline</span>
                      Sắp xếp theo số đường sống
                    </button>
                  </div>
                </div>
                <div class="filter-dropdown">
                  <button 
                    class="filter-icon-btn" 
                    @click.stop="toggleLangDropdown('sequence')"
                    :title="getLangLabel(languageFilters.sequence)"
                  >
                    <span class="material-symbols-outlined">language</span>
                  </button>
                  <div 
                    v-if="activeLangDropdown === 'sequence'" 
                    class="filter-dropdown-menu"
                    @click.stop
                  >
                    <button 
                      class="filter-option" 
                      :class="{ active: languageFilters.sequence === 'all' }"
                      @click="setLangFilter('sequence', 'all')"
                    >
                      <span class="material-symbols-outlined">public</span>
                      Tất cả ngôn ngữ
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: languageFilters.sequence === 'en-US' }"
                      @click="setLangFilter('sequence', 'en-US')"
                    >
                      <span class="material-symbols-outlined">flag</span>
                      Tiếng Anh
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: languageFilters.sequence === 'vi-VN' }"
                      @click="setLangFilter('sequence', 'vi-VN')"
                    >
                      <span class="material-symbols-outlined">flag</span>
                      Tiếng Việt
                    </button>
                  </div>
                </div>
                <button 
                  class="btn-refresh-section" 
                  @click="refreshDiagramsByType('sequence')"
                  :disabled="refreshingDiagrams.sequence"
                  title="Làm mới sơ đồ tuần tự"
                >
                  <span 
                    v-if="refreshingDiagrams.sequence" 
                    class="loading-spinner-small"
                  ></span>
                  <span 
                    v-else 
                    class="material-symbols-outlined"
                  >refresh</span>
                </button>
                <button 
                  class="btn-generate-section" 
                  @click="generateSpecificDiagram('sequence')"
                  title="Sinh sơ đồ tuần tự"
                >
                  <span class="material-symbols-outlined">auto_awesome</span>
                  Sinh
                </button>
              </div>
            </div>
          </div>

          <div class="diagrams-scroll-container-wrapper">
            <!-- Scroll Arrow Left -->
            <button 
              v-if="scrollStates.sequence.canScrollLeft"
              class="scroll-arrow scroll-arrow-left" 
              @click="scrollDiagrams('sequence', 'left')"
            >
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            
            <div class="diagrams-scroll-container" ref="sequenceScrollContainer">
              <div class="diagrams-scroll-content" ref="sequenceScrollContent">

                <div
                  v-for="diagram in filteredSequenceDiagrams"
                  :key="diagram.id || diagram._id"
                  class="diagram-card"
                  @click="editDiagram(diagram)"
                >
                  <div class="diagram-preview">
                    <img
                      v-if="diagram.previewImage"
                      :src="diagram.previewImage"
                      :alt="diagram.name || 'Sequence Diagram'"
                      class="preview-image"
                      @load="onPreviewImageLoad"
                      @error="onPreviewImageError(diagram, $event)"
                    />
                    <div v-else class="generating-preview">
                      <div class="loading-spinner-small"></div>
                      <span>Đang tạo bản xem trước...</span>
                    </div>
                    <!-- Luôn render renderer để có thể export, ẩn khi đã có previewImage -->
                    <div class="preview-generator" :class="{ 'hidden-renderer': diagram.previewImage }">
                      <SequenceDiagramRenderer
                        :ref="`previewGenerator_${diagram.id || diagram._id}`"
                        :diagram-data="diagram"
                        :preview-mode="true"
                        :auto-generate-preview="!diagram.previewImage"
                        :optimize-for-preview="true"
                        @preview-generated="handlePreviewGenerated(diagram, $event)"
                        class="hidden-renderer"
                      />
                    </div>

                    <div class="diagram-overlay">
                      <div class="export-dropdown">
                        <button
                          class="btn-icon export-toggle"
                          @click.stop="toggleExportDropdown(diagram)"
                          title="Xuất"
                        >
                          <span class="material-symbols-outlined">download</span>
                        </button>
                        <div
                          v-if="activeExportDropdown === (diagram.id || diagram._id)"
                          class="export-options"
                        >
                          <button class="export-option" @click.stop="exportDiagramAsPNG(diagram)">
                            <span class="material-symbols-outlined">image</span>
                            Xuất PNG
                          </button>
                          <button class="export-option" @click.stop="exportDiagramAsSVG(diagram)">
                            <span class="material-symbols-outlined">code</span>
                            Xuất SVG
                          </button>
                        </div>
                      </div>
                      <button
                        class="btn-icon danger"
                        @click.stop="deleteDiagram(diagram.id || diagram._id, $event)"
                        title="Xoá"
                      >
                        <span class="material-symbols-outlined">delete</span>
                      </button>
                    </div>
                  </div>
                  <div class="diagram-info">
                    <h4>{{ getSafeValue(diagram.name, 'Sơ đồ chưa đặt tên') }}</h4>
                    <p class="diagram-description">
                      {{ getSafeValue(diagram.description, 'Chưa có mô tả') }}
                    </p>
                    <div class="diagram-meta">
                      <span class="meta-item">
                        <span class="material-symbols-outlined">language</span>
                        {{ getLanguageCode(diagram.lang) }}
                      </span>
                      <span class="meta-item diagram-type-badge type-sequence"> Tuần tự </span>
                    </div>
                    <div class="diagram-stats">
                      <span class="stat-badge">
                        <span class="material-symbols-outlined">timeline</span>
                        {{ getSafeArrayLength(diagram.lifelines) }}
                      </span>
                      <span class="stat-badge">
                        <span class="material-symbols-outlined">link</span>
                        {{ getRelationshipCount(diagram) }}
                      </span>
                    </div>
                  </div>
                </div>

                <!-- Empty State for Sequence Diagrams -->
                <div v-if="filteredSequenceDiagrams.length === 0" class="empty-section">
                  <div class="empty-icon">
                    <span class="material-symbols-outlined">timeline</span>
                  </div>
                  <h4>Chưa có sơ đồ tuần tự</h4>
                  <p>Sinh sơ đồ tuần tự để trực quan hoá tương tác giữa các đối tượng.</p>
                  <button class="btn-primary small" @click="generateSpecificDiagram('sequence')">
                    <span class="material-symbols-outlined">auto_awesome</span>
                    Sinh sơ đồ tuần tự
                  </button>
                </div>
              </div>
            </div>
            
            <!-- Scroll Arrow Right -->
            <button 
              v-if="scrollStates.sequence.canScrollRight"
              class="scroll-arrow scroll-arrow-right" 
              @click="scrollDiagrams('sequence', 'right')"
            >
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Generate Diagram Modal -->
      <div v-if="showGenerateModal" class="modal-overlay">
        <div class="modal-content">
          <div class="modal-header">
            <h3>Sinh {{ getDiagramTypeName() }}</h3>
            <button class="btn-close" @click="closeGenerateModal">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="modal-body">
            <form @submit.prevent="generateDiagram">
              <!-- Diagram Type is now fixed based on which button was clicked -->
              <!-- Language is automatically set from project settings -->

              <!-- Sequence Diagram Options -->
              <div class="form-group" v-if="generateForm.type === 'sequence'">
                <label class="required">Use case</label>
                <select v-model="generateForm.usecaseId" required>
                  <option value="">Chọn use case</option>
                  <option
                    v-for="usecase in availableUsecases"
                    :key="getUsecaseId(usecase)"
                    :value="getUsecaseId(usecase)"
                  >
                    {{ usecase.name || usecase.title }}
                  </option>
                </select>
                <div v-if="!availableUsecases.length" class="field-help">
                  Chưa có use case. Hãy tạo use case trước.
                </div>
              </div>

              <!-- Activity Diagram Options -->
              <div class="form-group" v-if="generateForm.type === 'activity'">
                <label class="required">Nguồn sinh</label>
                <select v-model="generateForm.sourceType" required>
                  <option value="usecase">Từ use case</option>
                  <option value="actor">Từ tác nhân</option>
                </select>
              </div>

              <!-- Activity Diagram - Use Case Source -->
              <div
                class="form-group"
                v-if="generateForm.type === 'activity' && generateForm.sourceType === 'usecase'"
              >
                <label class="required">Use case</label>
                <select v-model="generateForm.requirementId" required>
                  <option value="">Chọn use case</option>
                  <option
                    v-for="usecase in availableUsecases"
                    :key="getUsecaseId(usecase)"
                    :value="getUsecaseId(usecase)"
                  >
                    {{ usecase.name || usecase.title }}
                  </option>
                </select>
                <div v-if="!availableUsecases.length" class="field-help">
                  Chưa có use case. Hãy tạo use case trước.
                </div>
              </div>

              <!-- Activity Diagram - Actor Source -->
              <div
                class="form-group"
                v-if="generateForm.type === 'activity' && generateForm.sourceType === 'actor'"
              >
                <label class="required">Tác nhân</label>
                <input
                  v-model="generateForm.actor"
                  type="text"
                  placeholder="Nhập tên tác nhân"
                  required
                />
              </div>

              <!-- <div class="form-group">
                <label>Mô tả</label>
                <textarea
                  v-model="generateForm.description"
                  rows="3"
                  placeholder="Nhập mô tả sơ đồ"
                ></textarea>
              </div> -->

              <div class="modal-actions">
                <button type="button" class="btn-secondary" @click="closeGenerateModal">
                  Huỷ
                </button>
                <button type="submit" class="btn-primary" :disabled="!canGenerate">
                  {{ `Sinh ${getDiagramTypeName()}` }}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Diagram Editor Modal -->
      <div v-if="editingDiagram" class="modal-overlay large">
        <div class="modal-content fullscreen">
          <div class="modal-header">
            <h3>{{ editingDiagram.name }}</h3>
            <div class="modal-actions-header">
              <span class="diagram-type-label">{{ getDiagramTypeLabel(editingDiagram) }}</span>
              <button class="btn-close" @click="closeEditor">
                <span class="material-symbols-outlined">close</span>
              </button>
            </div>
          </div>

          <div class="modal-body editor-body">
            <div class="editor-content">
              <div class="editor-main">
                <component
                  :is="getEditorComponent()"
                  ref="diagramEditor"
                  :diagram-data="editingDiagram"
                  :editable="true"
                  :show-labels="showElementLabels"
                  :zoom-level="zoomLevel"
                  :project-language="project?.language || 'vi-VN'"
                  @element-selected="handleElementSelect"
                  @position-updated="handlePositionUpdate"
                  @element-dragged="handleElementDrag"
                  @diagram-updated="handleDiagramUpdated"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Sharing Modal -->
    <ProjectSharingModal
      v-if="showSharingModal"
      :project-id="project._id"
      @close="showSharingModal = false"
    />
  </div>
</template>

<script>
import { appConfirm } from '@/utils/dialog'
import { getProjectDetail } from '@/api/project'
import { usecaseApi, importUsecaseDiagram } from '@/api/project'
import {
  getUsecaseDiagrams,
  getUsecaseDiagramById,
  generateUsecaseDiagram,
  deleteUsecaseDiagram,
  updateMultiplePositions,
} from '@/api/ucd'
import {
  getActivityDiagrams,
  getActivityDiagramById,
  generateFromUsecase,
  generateFromActor,
  deleteActivityDiagram,
  updateMultipleNodePositions,
} from '@/api/avd'

import { getSequenceDiagrams, getSequenceDiagramById, generateSequenceDiagram, deleteSequenceDiagram } from '@/api/sqd'
import { useToast } from 'vue-toastification'
import ProjectSharingModal from '@/components/ProjectSharingModal.vue'
import UCDRenderer from '@/components/uml/usecase_diagram/UCDRenderer.vue'
import ActivityDiagramRenderer from '@/components/uml/activity_diagram/ActivityDiagramRenderer.vue'
import SequenceDiagramRenderer from '@/components/uml/sequence_diagram/SequenceDiagramRenderer.vue'
import { useActiveMembers } from '@/utils/useActiveMembers'
import {
  saveSelectedVersion,
  getSelectedOrDefaultVersion,
  filterApprovedVersions,
  isOwner as checkIsOwner,
} from '@/utils/versionSync'
import eventBus from '@/utils/eventBus'
import { socket } from '@/utils/socket'

export default {
  name: 'UmlManagement',
  components: {
    ProjectSharingModal,
    UCDRenderer,
    ActivityDiagramRenderer,
    SequenceDiagramRenderer,
  },
  setup() {
    const { activeUsers, initSocketConnection, cleanupSocketConnection } = useActiveMembers()
    return {
      activeUsers,
      initSocketConnection,
      cleanupSocketConnection,
    }
  },
  data() {
    return {
      project: {},
      versions: [],
      selectedVersionId: null,
      buildingFromUsecases: false,
      // Combined diagrams data
      usecaseDiagrams: [],
      activityDiagrams: [],
      sequenceDiagrams: [],
      loading: false,
      showGenerateModal: false,
      showSharingModal: false,
      editingDiagram: null,
      generateForm: {
        type: 'usecase',
        lang: 'en-US',
        description: '',
        usecaseId: '',
        sourceType: 'usecase',
        requirementId: '',
        actor: '',
      },
      availableUsecases: [],
      // Editor state
      selectedElement: null,
      selectedElementType: null,
      // View settings
      showElementLabels: true,
      zoomLevel: 1,
      // Preview management
      previewCache: new Map(),
      generatingPreviews: new Set(),
      activeExportDropdown: null,
      // Cache key prefix để tránh conflict giữa các projects/versions
      cacheKeyPrefix: null,
      // Filter và search
      searchFilters: {
        usecase: '',
        activity: '',
        sequence: '',
      },
      // tiêu chí sắp xếp đang chọn (dùng chung cho cả ba loại sơ đồ; phải khai báo để danh sách sắp xếp lại khi đổi)
      globalSortFilter: 'name',
      sortFilters: {
        usecase: 'name',
        activity: 'name',
        sequence: 'name',
      },
      languageFilters: {
        usecase: 'all',
        activity: 'all',
        sequence: 'all',
      },
      toast: useToast(),
      saveTimeout: null,
      // Track changed nodes for activity diagram (debounce save)
      activityChangedNodes: null,
      // Track if diagram has been modified
      diagramHasChanges: false,
      // Scroll handlers để cleanup
      scrollHandlers: null,
      // Scroll button states - track để reactive
      scrollStates: {
        usecase: { canScrollLeft: false, canScrollRight: false },
        activity: { canScrollLeft: false, canScrollRight: false },
        sequence: { canScrollLeft: false, canScrollRight: false },
      },
      // Dropdown states for sort and filter
      activeSortDropdown: null,
      activeLangDropdown: null,
      // Track refreshing state for each diagram type
      refreshingDiagrams: {
        usecase: false,
        activity: false,
        sequence: false,
      },
    }
  },
  computed: {
    filteredUsecaseDiagrams() {
      let filtered = this.usecaseDiagrams

      // Search filter
      if (this.searchFilters.usecase) {
        const searchTerm = this.searchFilters.usecase.toLowerCase()
        filtered = filtered.filter(
          (diagram) =>
            diagram.name?.toLowerCase().includes(searchTerm) ||
            diagram.description?.toLowerCase().includes(searchTerm)
        )
      }

      // Language filter
      if (this.languageFilters.usecase !== 'all') {
        filtered = filtered.filter((diagram) => diagram.lang === this.languageFilters.usecase)
      }

      // Sort
      switch (this.globalSortFilter) {
        case 'name':
          filtered = filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
          break
        case 'date':
          filtered = filtered.sort(
            (a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)
          )
          break
        case 'created':
          filtered = filtered.sort(
            (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
          )
          break
        case 'actors':
          filtered = filtered.sort((a, b) => (b.actors?.length || 0) - (a.actors?.length || 0))
          break
        case 'usecases':
          filtered = filtered.sort((a, b) => (b.usecases?.length || 0) - (a.usecases?.length || 0))
          break
      }

      return filtered
    },
    filteredActivityDiagrams() {
      let filtered = this.activityDiagrams

      // Search filter
      if (this.searchFilters.activity) {
        const searchTerm = this.searchFilters.activity.toLowerCase()
        filtered = filtered.filter(
          (diagram) =>
            diagram.name?.toLowerCase().includes(searchTerm) ||
            diagram.description?.toLowerCase().includes(searchTerm)
        )
      }

      // Language filter
      if (this.languageFilters.activity !== 'all') {
        filtered = filtered.filter((diagram) => diagram.lang === this.languageFilters.activity)
      }

      // Sort
      switch (this.globalSortFilter) {
        case 'name':
          filtered = filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
          break
        case 'date':
          filtered = filtered.sort(
            (a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)
          )
          break
        case 'created':
          filtered = filtered.sort(
            (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
          )
          break
        case 'nodes':
          filtered = filtered.sort((a, b) => (b.nodes?.length || 0) - (a.nodes?.length || 0))
          break
      }

      return filtered
    },
    filteredSequenceDiagrams() {
      let filtered = this.sequenceDiagrams

      // Search filter
      if (this.searchFilters.sequence) {
        const searchTerm = this.searchFilters.sequence.toLowerCase()
        filtered = filtered.filter(
          (diagram) =>
            diagram.name?.toLowerCase().includes(searchTerm) ||
            diagram.description?.toLowerCase().includes(searchTerm)
        )
      }

      // Language filter
      if (this.languageFilters.sequence !== 'all') {
        filtered = filtered.filter((diagram) => diagram.lang === this.languageFilters.sequence)
      }

      // Sort
      switch (this.globalSortFilter) {
        case 'name':
          filtered = filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
          break
        case 'date':
          filtered = filtered.sort(
            (a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)
          )
          break
        case 'created':
          filtered = filtered.sort(
            (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
          )
          break
        case 'lifelines':
          filtered = filtered.sort(
            (a, b) => (b.lifelines?.length || 0) - (a.lifelines?.length || 0)
          )
          break
      }

      return filtered
    },
    canGenerate() {
      // Kiểm tra điều kiện generate dựa trên loại diagram
      if (this.generateForm.type === 'sequence') {
        return !!this.generateForm.usecaseId
      }
      if (this.generateForm.type === 'activity') {
        if (this.generateForm.sourceType === 'usecase') {
          return !!this.generateForm.requirementId
        } else {
          return !!this.generateForm.actor?.trim()
        }
      }
      // Use case diagram luôn có thể generate
      return true
    },
  },
  watch: {
    filteredUsecaseDiagrams: {
      handler(newDiagrams) {
        this.triggerPreviewGenerationForDiagrams(newDiagrams, 'usecase')
        this.$nextTick(() => {
          setTimeout(() => {
            this.updateScrollButtons('usecase')
          }, 150)
        })
      },
      deep: true,
      immediate: false,
    },
    filteredActivityDiagrams: {
      handler(newDiagrams) {
        this.triggerPreviewGenerationForDiagrams(newDiagrams, 'activity')
        this.$nextTick(() => {
          setTimeout(() => {
            this.updateScrollButtons('activity')
          }, 150)
        })
      },
      deep: true,
      immediate: false,
    },
    filteredSequenceDiagrams: {
      handler(newDiagrams) {
        this.triggerPreviewGenerationForDiagrams(newDiagrams, 'sequence')
        this.$nextTick(() => {
          setTimeout(() => {
            this.updateScrollButtons('sequence')
          }, 150)
        })
      },
      deep: true,
      immediate: false,
    },
  },
  async created() {
    const projectId = this.$route.params.id
    if (projectId) {
      await this.fetchProjectData(projectId)
      await this.loadAvailableUsecases()
      await this.loadDiagrams()
      this.initSocketConnection(projectId)
      this.initVersionSocketListeners(projectId)
    }
    document.addEventListener('click', this.handleClickOutside)

    // Listen for version-approved event from PreviewModal
    eventBus.on('version-approved', this.handleVersionApproved)
  },
  beforeUnmount() {
    if (this.project._id) {
      this.cleanupSocketConnection(this.project._id)
      this.cleanupVersionSocketListeners()
    }

    // Cleanup scroll event listeners
    if (this.scrollHandlers) {
      this.scrollHandlers.forEach(({ container, handler }) => {
        container.removeEventListener('scroll', handler)
      })
      this.scrollHandlers.clear()
    }

    // Remove event listener
    eventBus.off('version-approved', this.handleVersionApproved)
    document.removeEventListener('click', this.handleClickOutside)
  },
  methods: {
    // Helper: Normalize ID (convert ObjectId to string)
    normalizeId(id) {
      if (!id) return null
      if (typeof id === 'object' && id.$oid) {
        return id.$oid
      }
      if (typeof id === 'object' && id.toString) {
        return id.toString()
      }
      return String(id)
    },
    // Helper: Get usecase ID (support both _id and id for backward compatibility)
    getUsecaseId(uc) {
      if (!uc) return ''
      return String(uc._id || uc.id || '')
    },
    // Navigation
    navigateToUsecase() {
      this.$router.push({
        name: 'Editor',
        params: { id: this.project._id },
      })
    },
    navigateToOutput() {
      this.$router.push({
        name: 'OutputManagement',
        params: { id: this.project._id },
      })
    },
    // Data methods
    async fetchProjectData(projectId) {
      try {
        const userId = 'CURRENT_LOGGED_IN_USER_ID'
        const { data } = await getProjectDetail(projectId, userId)
        const result = data.data || data
        this.project = result.project || {}
        // Lọc bỏ version tạm thời, chỉ giữ version đã được approve
        const allVersions = result.versions || []
        this.versions = filterApprovedVersions(allVersions)

        // Sử dụng version sync utility
        const currentVersionId = result.current_version?._id
        this.selectedVersionId = getSelectedOrDefaultVersion(
          projectId,
          this.versions,
          currentVersionId
        )

        if (this.selectedVersionId) {
          saveSelectedVersion(projectId, this.selectedVersionId)
        }
      } catch (err) {
        console.error('Error fetching project details:', err)
        this.toast.error('Không tải được dữ liệu dự án')
      }
    },
    async loadAvailableUsecases() {
      if (!this.selectedVersionId) {
        this.availableUsecases = []
        return
      }
      try {
        const response = await usecaseApi.getUsecases(this.selectedVersionId)
        this.availableUsecases = response.data.data || []
        console.log('📋 Loaded available usecases:', this.availableUsecases)
      } catch (error) {
        console.error('Error loading usecases:', error)
        this.availableUsecases = []
        this.toast.error('Không tải được use case')
      }
    },
    async loadDiagrams() {
      if (!this.selectedVersionId) {
        this.usecaseDiagrams = []
        this.activityDiagrams = []
        this.sequenceDiagrams = []
        return
      }
      this.loading = true
      try {
        // Load all diagram types in parallel
        const [usecaseResponse, activityResponse, sequenceResponse] = await Promise.all([
          getUsecaseDiagrams(this.selectedVersionId).catch(() => ({ data: { data: [] } })),
          getActivityDiagrams(this.selectedVersionId).catch(() => ({ data: { data: [] } })),
          getSequenceDiagrams(this.selectedVersionId).catch(() => ({ data: { data: [] } })),
        ])

        this.usecaseDiagrams = this.processDiagrams(usecaseResponse.data?.data || [], 'usecase')
        this.activityDiagrams = this.processDiagrams(activityResponse.data?.data || [], 'activity')
        this.sequenceDiagrams = this.processDiagrams(sequenceResponse.data?.data || [], 'sequence')

        this.$nextTick(() => {
          setTimeout(() => {
            this.triggerPreviewGenerationForAllDiagrams()
          }, 300)
        })
      } catch (err) {
        console.error('Error loading diagrams:', err)
        this.toast.error('Không tải được sơ đồ')
        this.usecaseDiagrams = []
        this.activityDiagrams = []
        this.sequenceDiagrams = []
      } finally {
        this.loading = false
      }
    },
    processDiagrams(diagrams, type) {
      return diagrams.map((diagram) => {
        const diagramId = diagram.id || diagram._id
        if (this.previewCache.has(diagramId)) {
          return {
            ...diagram,
            previewImage: this.previewCache.get(diagramId),
            _type: type,
          }
        }
        return {
          ...diagram,
          _type: type,
        }
      })
    },
    // Diagram Type Helpers
    getDiagramTypeName(plural = false) {
      const names = {
        usecase: plural ? 'Sơ đồ use case' : 'Use Case Diagram',
        activity: plural ? 'Sơ đồ hoạt động' : 'Activity Diagram',
        sequence: plural ? 'Sơ đồ tuần tự' : 'Sequence Diagram',
      }
      return names[this.generateForm.type] || 'Diagram'
    },
    getDiagramTypeLabel(diagram) {
      const type = diagram._type || this.generateForm.type
      const labels = {
        usecase: 'Use case',
        activity: 'Activity',
        sequence: 'Sequence',
      }
      return labels[type] || 'Diagram'
    },
    getDiagramTypeClass(diagram) {
      const type = diagram._type || this.generateForm.type
      return `type-${type}`
    },
    getDiagramIcon(diagram) {
      const type = diagram ? diagram._type || this.generateForm.type : this.generateForm.type
      const icons = {
        usecase: 'account_tree',
        activity: 'play_arrow',
        sequence: 'timeline',
      }
      return icons[type] || 'schema'
    },
    getEditorComponent() {
      const components = {
        usecase: 'UCDRenderer',
        activity: 'ActivityDiagramRenderer',
        sequence: 'SequenceDiagramRenderer',
      }
      const type = this.editingDiagram?._type || this.generateForm.type
      return components[type] || 'UCDRenderer'
    },
    getRelationshipCount(diagram) {
      const type = diagram._type || this.generateForm.type
      switch (type) {
        case 'usecase':
          return (diagram.associations?.length || 0) + (diagram.relationships?.length || 0)
        case 'activity':
          return diagram.edges?.length || 0
        case 'sequence':
          return diagram.messages?.length || 0
        default:
          return 0
      }
    },
    // Diagram actions
    generateNewDiagram() {
      this.generateForm.type = 'usecase'
      this.generateForm.lang = this.project?.language || 'vi-VN'
      this.generateForm.description = ''
      this.generateForm.usecaseId = ''
      this.generateForm.sourceType = 'usecase'
      this.generateForm.requirementId = ''
      this.generateForm.actor = ''

      this.showGenerateModal = true
    },
    generateSpecificDiagram(type) {
      this.generateForm.type = type
      this.generateForm.lang = this.project?.language || 'vi-VN'
      this.generateForm.description = ''
      this.generateForm.usecaseId = ''
      this.generateForm.sourceType = 'usecase'
      this.generateForm.requirementId = ''
      this.generateForm.actor = ''

      // Nếu không có usecase nào, hiển thị cảnh báo
      if (
        (type === 'sequence' ||
          (type === 'activity' && this.generateForm.sourceType === 'usecase')) &&
        this.availableUsecases.length === 0
      ) {
        this.toast.warning('Hãy tạo use case trước khi sinh sơ đồ')
        return
      }

      // Set type cố định và mở modal
      this.generateForm.type = type
      this.showGenerateModal = true
    },
    closeGenerateModal() {
      this.showGenerateModal = false
      this.resetGenerateForm()
    },
    async generateDiagram() {
      if (!this.selectedVersionId) {
        this.toast.error('Vui lòng chọn phiên bản trước')
        return
      }

      // Validate form
      if (!this.canGenerate) {
        this.toast.error('Vui lòng điền đủ các trường bắt buộc')
        return
      }

      // Lưu type và các giá trị cần thiết trước khi reset form
      const diagramType = this.generateForm.type
      const usecaseId = this.generateForm.usecaseId
      const requirementId = this.generateForm.requirementId
      const actor = this.generateForm.actor
      const sourceType = this.generateForm.sourceType
      const language = this.project?.language || this.generateForm.lang || 'vi-VN'

      // Close modal immediately - loading will be shown in ProjectLayout
      this.showGenerateModal = false // Chỉ đóng modal, không reset form
      
      try {
        let newDiagram

        switch (diagramType) {
          case 'activity':
            if (sourceType === 'usecase') {
              const { data } = await generateFromUsecase(
                this.selectedVersionId,
                requirementId,
                language
              )
              newDiagram = data?.data || data
            } else {
              const { data } = await generateFromActor(
                this.selectedVersionId,
                actor,
                language
              )
              newDiagram = data?.data || data
            }
            break
          case 'sequence': {
            const { data: sequenceData } = await generateSequenceDiagram(
              this.selectedVersionId,
              usecaseId,
              language
            )
            newDiagram = sequenceData?.data || sequenceData
            break
          }
          case 'usecase':
          default: {
            const { data: usecaseData } = await generateUsecaseDiagram(
              this.selectedVersionId,
              language
            )
            newDiagram = usecaseData?.data || usecaseData
            break
          }
        }

        if (newDiagram) {
          // Lấy tên diagram type trước khi reset form
          const diagramTypeNames = {
            usecase: 'Use Case Diagram',
            activity: 'Activity Diagram',
            sequence: 'Sequence Diagram',
          }
          const diagramTypeName = diagramTypeNames[diagramType] || 'Diagram'
          
          // Không gọi closeGenerateModal() ở đây vì sẽ reset form
          // Chỉ đóng modal
          this.showGenerateModal = false
          
          this.toast.success(`Đã sinh ${diagramTypeName} thành công!`)

          // Refresh diagrams from server to ensure data consistency
          await this.loadDiagrams()

          // Find the newly created diagram and open editor
          const diagramId = newDiagram._id || newDiagram.id
          const diagrams = this.getDiagramsByType(diagramType)
          const createdDiagram = diagrams.find((d) => (d._id || d.id) === diagramId)

          if (createdDiagram) {
            setTimeout(() => {
              this.triggerPreviewGeneration(createdDiagram)
            }, 1000)

            setTimeout(() => {
              this.editDiagram(createdDiagram)
            }, 500)
          }
        } else {
          throw new Error('No diagram data returned')
        }
      } catch (err) {
        console.error('Error generating diagram:', err)
        
        // Lấy tên diagram type trước khi reset form
        const diagramTypeNames = {
          usecase: 'Use Case Diagram',
          activity: 'Activity Diagram',
          sequence: 'Sequence Diagram',
        }
        const diagramTypeName = diagramTypeNames[diagramType] || 'Diagram'
        
        this.toast.error(
          `Sinh ${diagramTypeName} thất bại: ${ err.response?.data?.message || err.message }`
        )
      } finally {
        // Reset form sau khi hoàn thành (thành công hoặc lỗi)
        this.resetGenerateForm()
      }
    },
    // Dựng sơ đồ use case từ dữ liệu sẵn có (không cần AI): mỗi tác nhân nối với các use case của nó.
    async openManualEditor() {
      if (!this.selectedVersionId || this.buildingFromUsecases) return
      this.buildingFromUsecases = true
      try {
        await this.loadAvailableUsecases()
        const ucs = this.availableUsecases.filter((u) => (u.name || '').trim())
        if (!ucs.length) {
          this.toast.info('Phiên bản này chưa có use case để dựng sơ đồ')
          return
        }
        const actorOf = (u) => (u.actor?.name || u.role?.name || 'Người dùng').trim()
        const actors = [...new Set(ucs.map(actorOf))]
        const name = `Sơ đồ use case – ${this.project?.name || 'dự án'}`
        const { data } = await importUsecaseDiagram(this.selectedVersionId, {
          name,
          actors,
          usecases: ucs.map((u) => ({ title: u.name.trim(), description: u.goal || u.description || '' })),
          associations: ucs.map((u) => ({ actor: actorOf(u), usecase: u.name.trim() })),
        })
        // Phiên bản đã chốt thì máy chủ tạo bản nháp mới: chuyển sang bản đó
        const newVersion = data?.data?.versionId
        if (newVersion && newVersion !== this.selectedVersionId) {
          this.selectedVersionId = newVersion
          saveSelectedVersion(this.$route.params.id, newVersion)
        }
        await this.loadDiagrams()
        this.toast.success(data?.data?.replaced ? 'Đã cập nhật sơ đồ use case từ use case hiện có' : 'Đã dựng sơ đồ use case từ use case hiện có')
      } catch (error) {
        const errs = error.response?.data?.errors
        this.toast.error(`Không dựng được sơ đồ: ${Array.isArray(errs) ? errs.join('; ') : error.response?.data?.message || error.message}`)
      } finally {
        this.buildingFromUsecases = false
      }
    },
    editDiagram(diagram) {
      this.editingDiagram = { ...diagram }
      this.selectedElement = null
      this.zoomLevel = 1
      // Reset activity changed nodes khi mở editor mới
      this.activityChangedNodes = null
      // Reset flag thay đổi
      this.diagramHasChanges = false
    },
    async closeEditor() {
      const editedDiagramId = this.editingDiagram
        ? this.editingDiagram.id || this.editingDiagram._id
        : null
      const diagramType = this.editingDiagram?._type
      const hasChanges = this.diagramHasChanges

      // Clear save timeout nếu có
      if (this.saveTimeout) {
        clearTimeout(this.saveTimeout)
        this.saveTimeout = null
      }

      // Clear activity changed nodes
      this.activityChangedNodes = null

      // Reset flag thay đổi
      this.diagramHasChanges = false

      this.editingDiagram = null
      this.selectedElement = null

      // Chỉ refresh và regenerate preview nếu có thay đổi
      if (hasChanges && editedDiagramId && diagramType) {
        try {
          // Refresh diagram từ API để lấy data mới nhất (name, description, nodes, etc.)
          await this.refreshSingleDiagram(diagramType, editedDiagramId)
          
          // Đợi Vue reactivity cập nhật
          await this.$nextTick()
          
          // Tìm lại diagram sau khi refresh để đảm bảo có data mới nhất
          const diagrams = this.getDiagramsByType(diagramType)
          const diagram = diagrams.find((d) => {
            const dId = this.normalizeId(d.id || d._id)
            const targetId = this.normalizeId(editedDiagramId)
            return dId === targetId
          })
          
          if (diagram) {
            console.log('🔄 Regenerating preview for edited diagram:', editedDiagramId, {
              name: diagram.name,
              description: diagram.description,
              hasNodes: !!diagram.nodes?.length,
              nodesCount: diagram.nodes?.length || 0
            })
            
            // Xóa preview cache và preview image để force regenerate với data mới
            const normalizedId = this.normalizeId(editedDiagramId)
            this.previewCache.delete(normalizedId)
            delete diagram.previewImage
            
            // Force Vue reactivity update
            this.$forceUpdate()
            
            // Đợi Vue cập nhật DOM và props của renderer component
            await this.$nextTick()
            await new Promise(resolve => setTimeout(resolve, 100))
            
            // Đảm bảo diagram object có đầy đủ data trước khi regenerate
            const updatedDiagram = this.getDiagramsByType(diagramType).find((d) => {
              const dId = this.normalizeId(d.id || d._id)
              return dId === normalizedId
            })
            
            if (updatedDiagram && updatedDiagram.name) {
              // Regenerate preview với data mới
              this.regeneratePreview(updatedDiagram)
            } else {
              console.warn('⚠️ Diagram data not ready, retrying...', updatedDiagram)
              // Retry sau 200ms
              setTimeout(() => {
                const retryDiagram = this.getDiagramsByType(diagramType).find((d) => {
                  const dId = this.normalizeId(d.id || d._id)
                  return dId === normalizedId
                })
                if (retryDiagram) {
                  this.regeneratePreview(retryDiagram)
                }
              }, 200)
            }
          } else {
            console.warn('⚠️ Diagram not found after refresh:', editedDiagramId)
          }
        } catch (error) {
          console.error('Error refreshing diagram on close:', error)
          // Fallback: vẫn regenerate preview với data hiện tại
          const diagrams = this.getDiagramsByType(diagramType)
          const diagram = diagrams.find((d) => {
            const dId = this.normalizeId(d.id || d._id)
            const targetId = this.normalizeId(editedDiagramId)
            return dId === targetId
          })
          if (diagram) {
            this.previewCache.delete(editedDiagramId)
            delete diagram.previewImage
            this.regeneratePreview(diagram)
          }
        }
      }
    },
    getDiagramsByType(type) {
      switch (type) {
        case 'activity':
          return this.activityDiagrams
        case 'sequence':
          return this.sequenceDiagrams
        case 'usecase':
        default:
          return this.usecaseDiagrams
      }
    },
    async deleteDiagram(diagramId, event) {
      if (event) {
        event.stopPropagation()
      }

      const diagram = this.findDiagramById(diagramId)
      if (!diagram) return

      const diagramName = diagram?.name || 'Sơ đồ chưa đặt tên'
      const diagramType = diagram._type || 'usecase'

      if (
        !await appConfirm(`Xoá sơ đồ "${diagramName}"? Không thể hoàn tác.`)
      ) {
        return
      }

      const deleteButton = event?.target
      const originalHTML = deleteButton?.innerHTML
      if (deleteButton) {
        deleteButton.innerHTML = '<span class="loading-spinner-small"></span>'
        deleteButton.disabled = true
      }

      try {
        switch (diagramType) {
          case 'activity':
            await deleteActivityDiagram(diagramId)
            this.activityDiagrams = this.activityDiagrams.filter(
              (d) => (d.id || d._id) !== diagramId
            )
            break
          case 'sequence':
            await deleteSequenceDiagram(diagramId)
            this.sequenceDiagrams = this.sequenceDiagrams.filter(
              (d) => (d.id || d._id) !== diagramId
            )
            break
          case 'usecase':
          default:
            await deleteUsecaseDiagram(diagramId)
            this.usecaseDiagrams = this.usecaseDiagrams.filter((d) => (d.id || d._id) !== diagramId)
            break
        }

        // Xóa cache trong memory
        this.previewCache.delete(diagramId)
        this.generatingPreviews.delete(diagramId)

        if (
          this.editingDiagram &&
          (this.editingDiagram.id || this.editingDiagram._id) === diagramId
        ) {
          this.closeEditor()
        }

        this.toast.success(`Đã xoá sơ đồ`)
      } catch (err) {
        console.error('Error deleting diagram:', err)
        this.toast.error(err.response?.data?.message || err.message)
      } finally {
        if (deleteButton) {
          deleteButton.innerHTML = originalHTML
          deleteButton.disabled = false
        }
      }
    },
    findDiagramById(diagramId) {
      return (
        this.usecaseDiagrams.find((d) => (d.id || d._id) === diagramId) ||
        this.activityDiagrams.find((d) => (d.id || d._id) === diagramId) ||
        this.sequenceDiagrams.find((d) => (d.id || d._id) === diagramId)
      )
    },
    // Preview Generation
    triggerPreviewGenerationForAllDiagrams() {
      console.log('🔄 Starting preview generation for all diagrams...')
      this.triggerPreviewGenerationForDiagrams(this.usecaseDiagrams, 'usecase')
      this.triggerPreviewGenerationForDiagrams(this.activityDiagrams, 'activity')
      this.triggerPreviewGenerationForDiagrams(this.sequenceDiagrams, 'sequence')
    },
    triggerPreviewGenerationForDiagrams(diagrams) {
      diagrams.forEach((diagram, index) => {
        const diagramId = diagram.id || diagram._id
        const needsPreview = !diagram.previewImage && !this.previewCache.has(diagramId)
        if (needsPreview) {
          setTimeout(() => {
            this.triggerPreviewGeneration(diagram)
          }, index * 500)
        }
      })
    },
    async triggerPreviewGeneration(diagram) {
      const diagramId = diagram.id || diagram._id
      if (this.generatingPreviews.has(diagramId)) return

      this.generatingPreviews.add(diagramId)
      try {
        await this.$nextTick()
        const rendererRef = `previewGenerator_${diagramId}`
        if (this.$refs[rendererRef] && this.$refs[rendererRef][0]) {
          const renderer = this.$refs[rendererRef][0]
          if (typeof renderer.generatePreviewImage === 'function') {
            const previewData = await renderer.generatePreviewImage()
            if (previewData) {
              this.handlePreviewGenerated(diagram, previewData)
            }
          }
        }
      } catch (error) {
        console.error(`Error generating preview for ${diagramId}:`, error)
      } finally {
        this.generatingPreviews.delete(diagramId)
      }
    },
    // Export Methods
    async exportDiagramAsPNG(diagram) {
      try {
        const diagramId = diagram.id || diagram._id
        const rendererRef = `previewGenerator_${diagramId}`
        
        // Đợi renderer được mount nếu chưa có
        await this.$nextTick()
        
        // Tìm renderer trong $refs (có thể là array hoặc object)
        let renderer = null
        if (this.$refs[rendererRef]) {
          if (Array.isArray(this.$refs[rendererRef])) {
            renderer = this.$refs[rendererRef][0]
          } else {
            renderer = this.$refs[rendererRef]
          }
        }
        
        if (renderer && typeof renderer.exportAsPNG === 'function') {
          await renderer.exportAsPNG()
          this.toast.success('Đã xuất sơ đồ dạng PNG!')
        } else {
          console.error('Renderer not found or exportAsPNG method not available', {
            rendererRef,
            hasRef: !!this.$refs[rendererRef],
            renderer,
          })
          this.toast.error('Chức năng xuất chưa sẵn sàng. Vui lòng thử lại.')
        }
        this.closeExportDropdown()
      } catch (err) {
        console.error('Error exporting PNG:', err)
        this.toast.error('Xuất PNG thất bại:' + (err.message || 'Lỗi không rõ'))
      }
    },
    async exportDiagramAsSVG(diagram) {
      try {
        const diagramId = diagram.id || diagram._id
        const rendererRef = `previewGenerator_${diagramId}`
        
        // Đợi renderer được mount nếu chưa có
        await this.$nextTick()
        
        // Tìm renderer trong $refs (có thể là array hoặc object)
        let renderer = null
        if (this.$refs[rendererRef]) {
          if (Array.isArray(this.$refs[rendererRef])) {
            renderer = this.$refs[rendererRef][0]
          } else {
            renderer = this.$refs[rendererRef]
          }
        }
        
        if (renderer && typeof renderer.exportAsSVG === 'function') {
          renderer.exportAsSVG()
          this.toast.success('Đã xuất sơ đồ dạng SVG!')
        } else {
          console.error('Renderer not found or exportAsSVG method not available', {
            rendererRef,
            hasRef: !!this.$refs[rendererRef],
            renderer,
          })
          this.toast.error('Chức năng xuất chưa sẵn sàng. Vui lòng thử lại.')
        }
        this.closeExportDropdown()
      } catch (err) {
        console.error('Error exporting SVG:', err)
        this.toast.error('Xuất SVG thất bại:' + (err.message || 'Lỗi không rõ'))
      }
    },
    // Helper methods
    getSafeValue(value, defaultValue = '') {
      return value !== null && value !== undefined ? value : defaultValue
    },
    getSafeArrayLength(array) {
      return Array.isArray(array) ? array.length : 0
    },
    getLanguageCode(lang) {
      const codes = {
        'en-US': 'EN',
        'vi-VN': 'VI',
        en: 'EN',
        vi: 'VI',
      }
      return codes[lang] || 'EN'
    },
    formatDate(dateString) {
      if (!dateString) return 'Không có'
      return new Date(dateString).toLocaleDateString('vi-VN')
    },
    resetGenerateForm() {
      this.generateForm = {
        type: 'usecase',
        lang: this.project?.language || 'vi-VN',
        description: '',
        usecaseId: '',
        sourceType: 'usecase',
        requirementId: '',
        actor: '',
      }
    },
    handleVersionSelect(versionId) {
      // Chỉ Owner mới được phép select version
      if (!checkIsOwner(this.project)) {
        this.toast.warning('Chỉ chủ dự án mới được chuyển phiên bản')
        return
      }

      const oldVersionId = this.selectedVersionId
      this.selectedVersionId = versionId

      // Emit socket event để các thành viên khác biết version đã được switch
      if (socket && socket.connected) {
        socket.emit('version_event', {
          type: 'VERSION_SWITCHED',
          projectId: this.project._id,
          toVersionId: versionId,
          fromVersionId: oldVersionId,
          timestamp: new Date(),
        })
        console.log('📡 Emitted VERSION_SWITCHED socket event')
      }

      this.loadAvailableUsecases()
      this.loadDiagrams()
    },

    /**
     * Xử lý khi version được approve thành công từ PreviewModal
     */
    async handleVersionApproved(event) {
      // Chỉ xử lý nếu là project hiện tại
      if (!event || event.projectId !== this.project._id) {
        return
      }

      console.log('✅ Version approved event received:', event)

      const { versionId, version, newVersion } = event

      if (!versionId) {
        console.warn('⚠️ Invalid version-approved event: missing versionId', event)
        return
      }

      try {
        // Đợi một chút để backend cập nhật xong
        await new Promise((resolve) => setTimeout(resolve, 500))

        // Refresh project data để lấy version mới
        await this.fetchProjectData(this.project._id)

        // Đảm bảo version mới có trong danh sách (thêm vào nếu chưa có)
        let newVersionObj = this.versions.find((v) => v._id === versionId)

        if (!newVersionObj) {
          // Nếu chưa có trong danh sách, thử fetch lại một lần nữa
          console.log('🔄 Version not found, fetching project data again...')
          await new Promise((resolve) => setTimeout(resolve, 500))
          await this.fetchProjectData(this.project._id)
          newVersionObj = this.versions.find((v) => v._id === versionId)
        }

        // Nếu vẫn chưa có và có version object từ event, thêm vào
        if (!newVersionObj && version) {
          // Chỉ thêm nếu version đã được approve (version_temporary = false)
          if (version.version_temporary === false || version.version_temporary === undefined) {
            this.versions.push(version)
            newVersionObj = version
            console.log('✅ Added new approved version to list:', versionId)
          }
        }

        // Force set selectedVersionId ngay cả khi chưa có trong danh sách
        // Vì version đã được approve rồi, nên chắc chắn sẽ có
        this.selectedVersionId = versionId

        // Lưu vào localStorage để đồng bộ với các trang khác
        saveSelectedVersion(this.project._id, versionId)

        // Load cache cho version mới và refresh diagrams
        this.loadPreviewCache()
        await this.loadAvailableUsecases()
        await this.loadDiagrams()

        // Thông báo cho user
        this.toast.success(`Đã chuyển sang phiên bản đã duyệt: ${newVersion || versionId}`)

        this.$forceUpdate()
      } catch (error) {
        console.error('❌ Error handling version-approved event:', error)
        this.toast.error('Không chuyển được sang phiên bản đã duyệt')
      }
    },
    goBack() {
      this.$router.push('/dashboard')
    },
    async refreshDiagrams() {
      await this.loadAvailableUsecases()
      await this.loadDiagrams()
      this.toast.success('Đã làm mới sơ đồ')
    },
    async refreshDiagramsByType(type) {
      if (!this.selectedVersionId) {
        this.toast.error('Vui lòng chọn phiên bản trước')
        return
      }

      // Set refreshing state
      this.refreshingDiagrams[type] = true

      try {
        await this.loadAvailableUsecases()
        
        // Load only the specific diagram type
        switch (type) {
          case 'usecase': {
            const usecaseResponse = await getUsecaseDiagrams(this.selectedVersionId).catch(() => ({ data: { data: [] } }))
            this.usecaseDiagrams = this.processDiagrams(usecaseResponse.data?.data || [], 'usecase')
            break
          }
          case 'activity': {
            const activityResponse = await getActivityDiagrams(this.selectedVersionId).catch(() => ({ data: { data: [] } }))
            this.activityDiagrams = this.processDiagrams(activityResponse.data?.data || [], 'activity')
            break
          }
          case 'sequence': {
            const sequenceResponse = await getSequenceDiagrams(this.selectedVersionId).catch(() => ({ data: { data: [] } }))
            this.sequenceDiagrams = this.processDiagrams(sequenceResponse.data?.data || [], 'sequence')
            break
          }
        }

        // Trigger preview generation for refreshed diagrams
        this.$nextTick(() => {
          setTimeout(() => {
            const diagrams = this.getDiagramsByType(type)
            this.triggerPreviewGenerationForDiagrams(diagrams, type)
          }, 300)
        })

        const typeNames = {
          usecase: 'Use case',
          activity: 'Activity',
          sequence: 'Sequence',
        }
        this.toast.success(`Đã làm mới ${typeNames[type]}`)
      } catch (err) {
        console.error(`Error refreshing ${type} diagrams:`, err)
        this.toast.error(`Làm mới sơ đồ ${type} thất bại`)
      } finally {
        this.refreshingDiagrams[type] = false
      }
    },
    // Preview Image Management - removed getCacheKey as we no longer use localStorage

    loadPreviewCache() {
      // Removed localStorage cache loading
    },

    savePreviewToCache(diagramId, previewData) {
      // Removed localStorage cache saving - only keep in-memory cache
      this.previewCache.set(diagramId, previewData)
    },

    cleanupOldCache() {
      // Removed localStorage cache cleanup
    },

    handlePreviewGenerated(diagram, previewData) {
      if (previewData) {
        const diagramId = diagram.id || diagram._id
        this.previewCache.set(diagramId, previewData)
        // Save to persistent cache
        this.savePreviewToCache(diagramId, previewData)
        
        const diagrams = this.getDiagramsByType(diagram._type)
        const diagramIndex = diagrams.findIndex((d) => (d.id || d._id) === diagramId)
        if (diagramIndex !== -1) {
          diagrams[diagramIndex].previewImage = previewData
        }
      }
    },
    onPreviewImageLoad(event) {
      event.target.style.opacity = '1'
    },
    // Socket methods for version events
    initVersionSocketListeners(projectId) {
      if (!socket) return
      if (socket.connected) {
        socket.emit('join_project', projectId)
      }
      socket.on('version_event', this.handleVersionEvent)
      console.log('✅ Version socket listeners initialized for UmlManagement')
    },

    cleanupVersionSocketListeners() {
      if (socket) {
        socket.off('version_event', this.handleVersionEvent)
      }
    },

    handleVersionEvent(event) {
      const currentUserId = localStorage.getItem('userId')
      if (event.userId === currentUserId) return

      switch (event.type) {
        case 'VERSION_SWITCHED':
          this.handleRemoteVersionSwitched(event)
          break
        case 'VERSION_CREATED':
          this.handleRemoteVersionCreated(event)
          break
      }
    },

    async handleRemoteVersionSwitched(event) {
      if (event.projectId !== this.project._id) return
      this.selectedVersionId = event.toVersionId
      saveSelectedVersion(this.project._id, event.toVersionId)
      // Load cache cho version mới
      this.loadPreviewCache()
      await this.loadAvailableUsecases()
      await this.loadDiagrams()
      const version = this.versions.find((v) => v._id === event.toVersionId)
      if (version) {
        this.toast.info(`Đã chuyển sang phiên bản: ${version.version_number || event.toVersionId}`)
      }
    },

    async handleRemoteVersionCreated(event) {
      if (event.projectId !== this.project._id) return
      await this.fetchProjectData(this.project._id)
      if (
        event.version &&
        (event.version.version_temporary === false || event.version.version_temporary === undefined)
      ) {
        const exists = this.versions.find((v) => v._id === event.version._id)
        if (!exists) {
          this.versions.push(event.version)
        }
        this.selectedVersionId = event.version._id
        saveSelectedVersion(this.project._id, event.version._id)
        // Load cache cho version mới
        this.loadPreviewCache()
        await this.loadAvailableUsecases()
        await this.loadDiagrams()
        this.toast.info(`Đã tạo phiên bản mới: ${event.version.version_number || event.version._id}`)
      }
    },

    onPreviewImageError(diagram, event) {
      const diagramId = diagram.id || diagram._id
      event.target.style.display = 'none'
      if (!this.generatingPreviews.has(diagramId)) {
        this.triggerPreviewGeneration(diagram)
      }
    },
    async regeneratePreview(diagram) {
      const diagramId = diagram.id || diagram._id
      const normalizedId = this.normalizeId(diagramId)
      
      if (this.generatingPreviews.has(normalizedId)) return

      // Xóa cache trong memory
      this.previewCache.delete(normalizedId)
      
      // Tìm lại diagram từ list để đảm bảo có data mới nhất
      const diagrams = this.getDiagramsByType(diagram._type)
      const diagramIndex = diagrams.findIndex((d) => {
        const dId = this.normalizeId(d.id || d._id)
        return dId === normalizedId
      })
      
      if (diagramIndex !== -1) {
        // Cập nhật diagram object với data mới nhất từ list
        const latestDiagram = diagrams[diagramIndex]
        delete latestDiagram.previewImage
        
        // Đảm bảo diagram có đầy đủ data (name, description, nodes, etc.)
        if (!latestDiagram.name && diagram.name) {
          latestDiagram.name = diagram.name
        }
        if (!latestDiagram.description && diagram.description) {
          latestDiagram.description = diagram.description
        }
        if (!latestDiagram.nodes && diagram.nodes) {
          latestDiagram.nodes = diagram.nodes
        }
        if (!latestDiagram.edges && diagram.edges) {
          latestDiagram.edges = diagram.edges
        }
        if (!latestDiagram.lanes && diagram.lanes) {
          latestDiagram.lanes = diagram.lanes
        }
        
        // Sử dụng latestDiagram thay vì diagram parameter
        diagram = latestDiagram
      } else {
        // Nếu không tìm thấy, xóa preview image của diagram hiện tại
        delete diagram.previewImage
      }

      // Đợi Vue cập nhật props của renderer component
      await this.$nextTick()
      await new Promise(resolve => setTimeout(resolve, 50))

      // Gọi regeneratePreview trên renderer nếu có, nếu không thì gọi triggerPreviewGeneration
      const rendererRef = `previewGenerator_${normalizedId}`
      if (this.$refs[rendererRef] && this.$refs[rendererRef][0]) {
        const renderer = this.$refs[rendererRef][0]
        if (typeof renderer.regeneratePreview === 'function') {
          // Gọi regeneratePreview trên renderer (tương tự sequence diagram)
          renderer.regeneratePreview()
        } else if (typeof renderer.generatePreviewImage === 'function') {
          // Fallback: gọi generatePreviewImage nếu không có regeneratePreview
          const previewData = await renderer.generatePreviewImage()
          if (previewData) {
            this.handlePreviewGenerated(diagram, previewData)
          }
        }
      } else {
        // Nếu renderer chưa được mount, trigger preview generation
        this.triggerPreviewGeneration(diagram)
      }
    },
    // Export dropdown methods
    toggleExportDropdown(diagram) {
      const diagramId = diagram.id || diagram._id
      this.activeExportDropdown = this.activeExportDropdown === diagramId ? null : diagramId
    },
    closeExportDropdown() {
      this.activeExportDropdown = null
    },
    handleClickOutside(event) {
      if (!event.target.closest('.export-dropdown')) {
        this.closeExportDropdown()
      }
      if (!event.target.closest('.filter-dropdown')) {
        this.activeSortDropdown = null
        this.activeLangDropdown = null
      }
    },
    // Sort and filter dropdown methods
    toggleSortDropdown(type) {
      this.activeSortDropdown = this.activeSortDropdown === type ? null : type
      this.activeLangDropdown = null
    },
    toggleLangDropdown(type) {
      this.activeLangDropdown = this.activeLangDropdown === type ? null : type
      this.activeSortDropdown = null
    },
    setSortFilter(value) {
      this.globalSortFilter = value
      this.activeSortDropdown = null
    },
    setLangFilter(type, value) {
      this.languageFilters[type] = value
      this.activeLangDropdown = null
    },
    getSortLabel(value) {
      const labels = {
        name: 'Sắp xếp theo tên',
        date: 'Sắp xếp theo ngày',
        created: 'Sắp xếp theo ngày tạo',
        actors: 'Sắp xếp theo tác nhân',
        usecases: 'Sắp xếp theo use case',
        nodes: 'Sắp xếp theo số nút',
        lifelines: 'Sắp xếp theo số đường sống',
      }
      return labels[value] || 'Sắp xếp'
    },
    getLangLabel(value) {
      const labels = {
        all: 'Tất cả ngôn ngữ',
        'en-US': 'Tiếng Anh',
        'vi-VN': 'Tiếng Việt',
      }
      return labels[value] || 'Language'
    },
    // Editor Methods
    handleElementSelect(event) {
      if (!event) {
        this.selectedElement = null
        this.selectedElementType = null
        return
      }
      this.selectedElement = event.element
      this.selectedElementType = event.type
    },
    handlePositionUpdate({ element, type, position }) {
      if (!this.editingDiagram) return

      // Đánh dấu diagram có thay đổi
      this.diagramHasChanges = true

      const diagramType = this.editingDiagram._type

      switch (diagramType) {
        case 'usecase':
          this.handleUsecasePositionUpdate({ element, type, position })
          break
        case 'activity':
          this.handleActivityPositionUpdate({ element, type, position })
          // Lưu thông tin node đã thay đổi để debounce save
          if (type === 'node') {
            // Normalize ID để đảm bảo consistency
            const nodeId = this.normalizeId(element._originalData?._id || element._originalData?.id || element.id)
            if (nodeId) {
              // Lưu node đã thay đổi vào map để debounce save
              if (!this.activityChangedNodes) {
                this.activityChangedNodes = new Map()
              }
              this.activityChangedNodes.set(nodeId, {
                id: nodeId,
                position: {
                  x: Math.round(position.x),
                  y: Math.round(position.y),
                },
              })
            }
          }
          break
        case 'sequence':
          this.handleSequencePositionUpdate({ element, type, position })
          break
      }

      // Gọi onSaveStart để hiển thị "Saving..."
      if (this.$refs.diagramEditor && this.$refs.diagramEditor.onSaveStart) {
        this.$refs.diagramEditor.onSaveStart()
      }

      this.debounceSave()
    },

    async saveDiagramPositions() {
      if (!this.editingDiagram) return

      const diagramType = this.editingDiagram._type
      const diagramId = this.editingDiagram.id || this.editingDiagram._id

      try {
        switch (diagramType) {
          case 'usecase':
            await this.saveUsecasePositions(diagramId)
            break
          case 'activity':
            await this.saveActivityPositions(diagramId)
            break
          case 'sequence':
            await this.saveSequencePositions(diagramId)
            break
        }

        // Gọi onSaveComplete để hiển thị "Saved just now"
        if (this.$refs.diagramEditor && this.$refs.diagramEditor.onSaveComplete) {
          this.$refs.diagramEditor.onSaveComplete(true)
        }

        console.log('💾 Positions saved successfully')
      } catch (err) {
        console.error('❌ Error saving positions:', err)

        // Gọi onSaveComplete với false để hiển thị lỗi
        if (this.$refs.diagramEditor && this.$refs.diagramEditor.onSaveComplete) {
          this.$refs.diagramEditor.onSaveComplete(false)
        }

        this.toast.error('Lưu vị trí thất bại')
      }
    },

    // Thêm các phương thức xử lý cụ thể
    handleUsecasePositionUpdate({ element, type, position }) {
      if (type === 'actor') {
        const actorIndex = this.editingDiagram.actors.findIndex(
          (a) => (a._id || a.id) === (element._id || element.id)
        )
        if (actorIndex !== -1) {
          if (!this.editingDiagram.actors[actorIndex].position) {
            this.editingDiagram.actors[actorIndex].position = {}
          }
          this.editingDiagram.actors[actorIndex].position.x = Math.round(position.x)
          this.editingDiagram.actors[actorIndex].position.y = Math.round(position.y)
        }
      } else if (type === 'usecase') {
        const usecaseIndex = this.editingDiagram.usecases.findIndex(
          (uc) => (uc._id || uc.id) === (element._id || element.id)
        )
        if (usecaseIndex !== -1) {
          if (!this.editingDiagram.usecases[usecaseIndex].position) {
            this.editingDiagram.usecases[usecaseIndex].position = {}
          }
          this.editingDiagram.usecases[usecaseIndex].position.x = Math.round(position.x)
          this.editingDiagram.usecases[usecaseIndex].position.y = Math.round(position.y)
        }
      }
    },

    async saveUsecasePositions(diagramId) {
      const updates = {
        actors: this.editingDiagram.actors.map((actor) => ({
          id: actor._id || actor.id,
          position: actor.position || { x: 0, y: 0 },
        })),
        usecases: this.editingDiagram.usecases.map((usecase) => ({
          id: usecase._id || usecase.id,
          position: usecase.position || { x: 0, y: 0 },
        })),
      }

      await updateMultiplePositions(diagramId, updates)
    },

    // Activity diagram position update handler
    handleActivityPositionUpdate({ element, type, position }) {
      if (type === 'node') {
        // Normalize IDs để so sánh (giống sequence diagram)
        const elementId = this.normalizeId(element._originalData?._id || element._originalData?.id || element.id)
        const nodeIndex = this.editingDiagram.nodes.findIndex(
          (n) => {
            const nodeId = this.normalizeId(n._id || n.id)
            return nodeId === elementId
          }
        )
        if (nodeIndex !== -1) {
          if (!this.editingDiagram.nodes[nodeIndex].position) {
            this.editingDiagram.nodes[nodeIndex].position = { x: 0, y: 0 }
          }
          this.editingDiagram.nodes[nodeIndex].position.x = Math.round(position.x)
          this.editingDiagram.nodes[nodeIndex].position.y = Math.round(position.y)
        } else {
          console.warn('⚠️ Node not found in editingDiagram:', {
            elementId,
            element: element._originalData,
            availableNodes: this.editingDiagram.nodes.map((n, idx) => ({
              index: idx,
              _id: n._id,
              id: n.id,
              normalized: this.normalizeId(n._id || n.id),
              type: n.type,
              label: n.label
            }))
          })
        }
      }
    },

    handleSequencePositionUpdate({ element, type, position }) {
      if (!this.editingDiagram) return

      if (type === 'lifeline') {
        // Normalize IDs để so sánh
        const elementId = this.normalizeId(element._originalData?._id || element._originalData?.id || element.id)
        const lifelineIndex = this.editingDiagram.lifelines.findIndex(
          (ll) => {
            const llId = this.normalizeId(ll._id || ll.id)
            return llId === elementId
          }
        )
        if (lifelineIndex !== -1) {
          // Vue 3 không cần $set, chỉ cần assign trực tiếp
          if (!this.editingDiagram.lifelines[lifelineIndex].position) {
            this.editingDiagram.lifelines[lifelineIndex].position = { x: 0, y: 0 }
          }
          this.editingDiagram.lifelines[lifelineIndex].position = {
            x: Math.round(position.x),
            y: Math.round(position.y)
          }
        } else {
          console.warn('⚠️ Lifeline not found in editingDiagram:', {
            elementId,
            element: element._originalData,
            availableLifelines: this.editingDiagram.lifelines.map((ll, idx) => ({
              index: idx,
              _id: ll._id,
              id: ll.id,
              normalized: this.normalizeId(ll._id || ll.id),
              name: ll.name
            }))
          })
        }
      } else if (type === 'message') {
        const elementId = this.normalizeId(element._originalData?._id || element._originalData?.id || element.id)
        const messageIndex = this.editingDiagram.messages.findIndex(
          (msg) => {
            const msgId = this.normalizeId(msg._id || msg.id)
            return msgId === elementId
          }
        )
        if (messageIndex !== -1) {
          if (!this.editingDiagram.messages[messageIndex].position) {
            this.editingDiagram.messages[messageIndex].position = {}
          }
          this.editingDiagram.messages[messageIndex].position.y = Math.round(position.y)
        }
      }
    },

    async saveActivityPositions(diagramId) {
      // ✅ Tối ưu: Batch update tất cả nodes đã thay đổi trong một request
      if (!this.activityChangedNodes || this.activityChangedNodes.size === 0) {
        return
      }

      const nodesToSave = Array.from(this.activityChangedNodes.values())
      
      try {
        // ✅ Batch update: Gửi tất cả nodes cùng lúc thay vì từng node một
        const response = await updateMultipleNodePositions(diagramId, nodesToSave)
        
        // ✅ Cập nhật editingDiagram với dữ liệu mới từ server để UI cập nhật
        if (response?.data?.data) {
          const updatedDiagram = response.data.data
          if (this.editingDiagram && (this.editingDiagram.id || this.editingDiagram._id) === diagramId) {
            // Cập nhật nodes với position mới - sử dụng normalizeId để so sánh
            if (updatedDiagram.nodes) {
              updatedDiagram.nodes.forEach((updatedNode) => {
                const updatedNodeId = this.normalizeId(updatedNode._id || updatedNode.id)
                const localNodeIndex = this.editingDiagram.nodes.findIndex(
                  (n) => {
                    const nodeId = this.normalizeId(n._id || n.id)
                    return nodeId === updatedNodeId
                  }
                )
                if (localNodeIndex !== -1 && updatedNode.position) {
                  // Vue 3 không cần $set, chỉ cần assign trực tiếp
                  this.editingDiagram.nodes[localNodeIndex].position = {
                    x: updatedNode.position.x,
                    y: updatedNode.position.y,
                  }
                }
              })
            }
          }
        }
      } catch (err) {
        console.error('❌ Error saving activity diagram positions:', err)
        throw err
      }

      // Clear changed nodes sau khi save xong
      this.activityChangedNodes.clear()
    },

    async saveSequencePositions(diagramId) {
      if (!this.editingDiagram || !this.editingDiagram.lifelines) return

      try {
        const { updateMultiplePositions } = await import('@/api/sqd')
        
        // ✅ Tối ưu: Batch update tất cả lifelines và messages trong một request
        const lifelinesToSave = this.editingDiagram.lifelines
          .filter((ll) => ll.position && typeof ll.position.x === 'number' && typeof ll.position.y === 'number')
          .map((ll) => ({
            id: this.normalizeId(ll._id || ll.id),
            position: {
              x: Math.round(ll.position.x),
              y: Math.round(ll.position.y),
            }
          }))
          .filter((ll) => ll.id) // Chỉ lấy những lifeline có ID hợp lệ

        // Lấy messages có position đã thay đổi
        const messagesToSave = this.editingDiagram.messages
          ? this.editingDiagram.messages
              .filter((msg) => msg.position && typeof msg.position.y === 'number')
              .map((msg) => ({
                id: this.normalizeId(msg._id || msg.id),
                position: {
                  y: Math.round(msg.position.y),
                }
              }))
              .filter((msg) => msg.id) // Chỉ lấy những message có ID hợp lệ
          : []

        // Chỉ gửi request nếu có thay đổi
        if (lifelinesToSave.length === 0 && messagesToSave.length === 0) {
          return
        }

        const updates = {}
        if (lifelinesToSave.length > 0) {
          updates.lifelines = lifelinesToSave
        }
        if (messagesToSave.length > 0) {
          updates.messages = messagesToSave
        }

        console.log('💾 Saving sequence diagram positions (batch):', {
          diagramId,
          lifelinesCount: lifelinesToSave.length,
          messagesCount: messagesToSave.length,
        })

        await updateMultiplePositions(diagramId, updates)

        console.log('💾 Sequence diagram positions saved successfully')
      } catch (err) {
        console.error('❌ Error saving sequence diagram positions:', err)
        throw err
      }
    },
    handleElementDrag({ element, type, newPosition }) {
      this.handlePositionUpdate({ element, type, position: newPosition })
    },
    async handleDiagramUpdated(updatedDiagramData) {
      if (!this.editingDiagram) return

      const diagramType = this.editingDiagram._type
      const diagramId = this.editingDiagram.id || this.editingDiagram._id

      try {
        // Refresh the specific diagram type from API
        await this.refreshDiagramsByType(diagramType)
        
        // If updated data is provided, use it directly
        if (updatedDiagramData) {
          if (diagramType === 'usecase') {
            this.editingDiagram = {
              ...this.processDiagrams([updatedDiagramData], 'usecase')[0],
              _type: 'usecase',
            }
          } else {
            // For other diagram types, update from refreshed list
            const diagrams = this.getDiagramsByType(diagramType)
            const updatedDiagram = diagrams.find((d) => (d.id || d._id) === diagramId)
            if (updatedDiagram) {
              this.editingDiagram = {
                ...updatedDiagram,
                _type: diagramType,
              }
            }
          }
        } else {
          // Update editingDiagram with fresh data from refreshed list
          const diagrams = this.getDiagramsByType(diagramType)
          const updatedDiagram = diagrams.find((d) => (d.id || d._id) === diagramId)
          if (updatedDiagram) {
            this.editingDiagram = {
              ...updatedDiagram,
              _type: diagramType,
            }
          }
        }

        // Regenerate preview for the updated diagram in the list
        this.$nextTick(() => {
          const diagrams = this.getDiagramsByType(diagramType)
          const updatedDiagram = diagrams.find((d) => (d.id || d._id) === diagramId)
          if (updatedDiagram) {
            // Xóa preview image cũ để trigger regenerate
            delete updatedDiagram.previewImage
            // Trigger preview generation
            this.triggerPreviewGeneration(updatedDiagram)
          }
        })
      } catch (error) {
        console.error('Error refreshing diagram after update:', error)
        this.toast.error('Làm mới dữ liệu sơ đồ thất bại')
      }
    },
    debounceSave() {
      if (this.saveTimeout) {
        clearTimeout(this.saveTimeout)
      }
      // ✅ Tối ưu: Giảm debounce time từ 1500ms xuống 800ms vì đã dùng batch update
      // Batch update chỉ gửi 1 request thay vì nhiều requests, nên có thể giảm delay
      this.saveTimeout = setTimeout(() => {
        this.saveDiagramPositions()
      }, 800)
    },
    async refreshSingleDiagram(diagramType, diagramId) {
      if (!diagramId) return
      
      try {
        let updatedDiagram = null
        let response = null
        
        switch (diagramType) {
          case 'usecase':
            response = await getUsecaseDiagramById(diagramId)
            updatedDiagram = response?.data?.data || response?.data
            if (updatedDiagram) {
              const index = this.usecaseDiagrams.findIndex((d) => (d.id || d._id) === diagramId)
              if (index !== -1) {
                this.usecaseDiagrams[index] = {
                  ...this.processDiagrams([updatedDiagram], 'usecase')[0],
                  previewImage: this.usecaseDiagrams[index].previewImage, // Giữ preview image cũ
                }
              } else {
                // Nếu không tìm thấy trong list, thêm vào (trường hợp diagram mới được tạo)
                this.usecaseDiagrams.push(this.processDiagrams([updatedDiagram], 'usecase')[0])
              }
            }
            break
          case 'activity':
            response = await getActivityDiagramById(diagramId)
            updatedDiagram = response?.data?.data || response?.data
            if (updatedDiagram) {
              const normalizedDiagramId = this.normalizeId(diagramId)
              const index = this.activityDiagrams.findIndex((d) => {
                const dId = this.normalizeId(d.id || d._id)
                return dId === normalizedDiagramId
              })
              
              if (index !== -1) {
                // Process diagram với đầy đủ data (name, description, nodes, edges, lanes)
                const processedDiagram = this.processDiagrams([updatedDiagram], 'activity')[0]
                
                // Đảm bảo processedDiagram có đầy đủ data
                console.log('📝 Refreshing activity diagram:', {
                  id: processedDiagram.id || processedDiagram._id,
                  name: processedDiagram.name,
                  description: processedDiagram.description,
                  nodesCount: processedDiagram.nodes?.length || 0,
                  edgesCount: processedDiagram.edges?.length || 0,
                  lanesCount: processedDiagram.lanes?.length || 0
                })
                
                // Cập nhật diagram với đầy đủ data - không giữ preview image để force regenerate
                // Sử dụng Vue.set hoặc spread operator để đảm bảo reactivity
                this.activityDiagrams[index] = ({
                  ...processedDiagram,
                  // Không giữ preview image cũ - sẽ regenerate với data mới
                })
                
                // Xóa preview cache để force regenerate
                const diagramIdKey = processedDiagram.id || processedDiagram._id
                this.previewCache.delete(diagramIdKey)
                
                // Regenerate preview sau khi cập nhật để có preview với data mới
                // Không regenerate ở đây vì closeEditor sẽ handle
              } else {
                // Nếu không tìm thấy trong list, thêm vào (trường hợp diagram mới được tạo)
                const newDiagram = this.processDiagrams([updatedDiagram], 'activity')[0]
                this.activityDiagrams.push(newDiagram)
                // Trigger preview generation cho diagram mới
                this.$nextTick(() => {
                  this.triggerPreviewGeneration(newDiagram)
                })
              }
            }
            break
          case 'sequence':
            response = await getSequenceDiagramById(diagramId)
            updatedDiagram = response?.data?.data || response?.data
            if (updatedDiagram) {
              const index = this.sequenceDiagrams.findIndex((d) => (d.id || d._id) === diagramId)
              if (index !== -1) {
                this.sequenceDiagrams[index] = {
                  ...this.processDiagrams([updatedDiagram], 'sequence')[0],
                  previewImage: this.sequenceDiagrams[index].previewImage, // Giữ preview image cũ
                }
              } else {
                // Nếu không tìm thấy trong list, thêm vào (trường hợp diagram mới được tạo)
                this.sequenceDiagrams.push(this.processDiagrams([updatedDiagram], 'sequence')[0])
              }
            }
            break
        }
      } catch (err) {
        console.error('Error refreshing single diagram:', err)
        // Không fallback về loadDiagrams() để tránh refresh tất cả
        // Chỉ log error và giữ nguyên data hiện tại
      }
    },
    // Scroll methods - FIXED VERSION
    scrollDiagrams(type, direction) {
      const container = this.getScrollContainer(type)
      if (!container) return
      
      const scrollAmount = 400 // Scroll 400px mỗi lần
      const currentScroll = container.scrollLeft
      
      if (direction === 'left') {
        container.scrollTo({
          left: Math.max(0, currentScroll - scrollAmount),
          behavior: 'smooth'
        })
      } else {
        const maxScroll = container.scrollWidth - container.clientWidth
        container.scrollTo({
          left: Math.min(maxScroll, currentScroll + scrollAmount),
          behavior: 'smooth'
        })
      }
      
      // Update button states sau khi scroll - đợi scroll animation hoàn thành
      setTimeout(() => {
        this.updateScrollButtons(type)
      }, 100)
    },
    
    getScrollContainer(type) {
      const refName = `${type}ScrollContainer`
      const containerRef = this.$refs[refName]
      if (!containerRef) return null
      
      // Handle both array and single ref
      return Array.isArray(containerRef) ? containerRef[0] : containerRef
    },
    
    updateScrollButtons(type) {
      const container = this.getScrollContainer(type)
      if (!container) {
        // Nếu chưa có ref, set về false
        this.scrollStates[type] = { canScrollLeft: false, canScrollRight: false }
        return
      }
      
      // Kiểm tra xem có thể scroll không (scrollWidth > clientWidth)
      const scrollWidth = container.scrollWidth
      const clientWidth = container.clientWidth
      const canScroll = scrollWidth > clientWidth
      
      if (!canScroll) {
        // Không thể scroll
        this.scrollStates[type] = { canScrollLeft: false, canScrollRight: false }
        return
      }
      
      // Có thể scroll - kiểm tra vị trí hiện tại
      const scrollLeft = container.scrollLeft
      const maxScroll = scrollWidth - clientWidth
      
      // canScrollLeft: có thể scroll về trái nếu scrollLeft > threshold
      const canScrollLeft = scrollLeft > 5
      
      // canScrollRight: có thể scroll về phải nếu chưa đến cuối
      const canScrollRight = scrollLeft < (maxScroll - 5)
      
      // Update state
      this.scrollStates[type] = {
        canScrollLeft,
        canScrollRight,
      }
    },
  },
  mounted() {
    // Initialize scroll handlers map
    this.scrollHandlers = new Map()
    
    // Update scroll buttons khi component mounted - đợi DOM render xong
    this.$nextTick(() => {
      // Đợi thêm một chút để đảm bảo refs đã được mount và có kích thước
      setTimeout(() => {
        ['usecase', 'activity', 'sequence'].forEach(type => {
          this.updateScrollButtons(type)
        })
      }, 200)
    })
    
    // Listen scroll events để update button states
    this.$nextTick(() => {
      setTimeout(() => {
        ['usecase', 'activity', 'sequence'].forEach(type => {
          const container = this.getScrollContainer(type)
          if (container) {
            const handleScroll = () => {
              this.updateScrollButtons(type)
            }
            container.addEventListener('scroll', handleScroll)
            // Store handler để có thể remove sau
            this.scrollHandlers.set(`${type}ScrollContainer`, { container, handler: handleScroll })
            
            // Update buttons ngay sau khi add listener
            this.updateScrollButtons(type)
          }
        })
      }, 200)
    })
  },
  updated() {
    // Update scroll buttons khi component updated (có thể có thêm diagrams)
    this.$nextTick(() => {
      setTimeout(() => {
        ['usecase', 'activity', 'sequence'].forEach(type => {
          this.updateScrollButtons(type)
        })
      }, 100)
    })
  },
}
</script>

<style scoped>
.uml-management-view {
  padding: 30px;
  background: var(--sunken);
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  animation: fadeIn 0.5s ease;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.uml-content {
  flex: 1;
  max-width: 1400px;
  margin: 0 auto;
  margin-top: 24px;
  width: 100%;
  animation: fadeInUp 0.6s ease;
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Header */
.content-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 30px;
}

.header-left h2 {
  font-size: 2rem;
  font-weight: 700;
  background: var(--ink);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin: 0 0 8px 0;
}

.subtitle {
  color: var(--muted);
  margin: 0;
}

.header-actions {
  display: flex;
  gap: 12px;
}

/* Buttons */
.btn-primary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 24px;
  background: var(--ink);
  color: var(--ink-text);
  border: none;
  border-radius: 999px;
  font-weight: 600;
  font-size: 0.875rem;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.2);
  position: relative;
  overflow: hidden;
}

.btn-primary::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.2), transparent);
  transition: left 0.5s;
}

.btn-primary:hover:not(:disabled)::before {
  left: 100%;
}

.btn-primary:hover:not(:disabled) {
  background: var(--ink);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}

.btn-primary:active:not(:disabled) {
  transform: translateY(0);
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.2);
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.btn-primary.small {
  padding: 8px 16px;
  font-size: 0.875rem;
}

.btn-secondary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  background: var(--surface);
  color: var(--text);
  border: 1.5px solid var(--border);
  border-radius: 999px;
  font-weight: 500;
  font-size: 0.875rem;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.btn-secondary:hover {
  background: var(--bg);
  border-color: var(--border-strong);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}

.btn-secondary:active {
  transform: translateY(0);
}

.btn-icon {
  padding: 10px;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: var(--radius-field);
  cursor: pointer;
  color: var(--text);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  position: relative;
  overflow: hidden;
}

.btn-icon::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.3), transparent);
  transition: left 0.5s;
}

.btn-icon:hover::before {
  left: 100%;
}

.btn-icon:hover {
  background: rgba(255, 255, 255, 1);
  transform: scale(1.15) translateY(-2px);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
}

.btn-icon.danger:hover {
  background: var(--sunken);
  color: var(--danger);
  border-color: rgba(220, 38, 38, 0.3);
}

.btn-close {
  padding: 8px;
  border: none;
  background: transparent;
  border-radius: var(--radius-sm);
  cursor: pointer;
  color: var(--muted);
  transition: background 0.3s ease;
}

.btn-close:hover {
  background: var(--sunken);
  color: var(--text);
}

/* Navigation Tabs */

/* Diagrams Display */
.diagrams-display {
  display: flex;
  flex-direction: column;
  gap: 32px;
}

.diagram-section {
  background: var(--surface);
  border-radius: var(--radius);
  padding: 32px;
  box-shadow: var(--shadow);
  margin-bottom: 32px;
  border: 1px solid rgba(226, 232, 240, 0.8);
  transition: all 0.3s ease;
}

.diagram-section:hover {
  box-shadow: var(--shadow);
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  padding-bottom: 20px;
  border-bottom: 2px solid var(--border);
  position: relative;
  gap: 16px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.section-title h3 {
  font-size: 1.75rem;
  font-weight: 700;
  background: var(--ink);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin: 0;
  position: relative;
  padding-left: 12px;
}

.section-title h3::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 4px;
  height: 24px;
  background: var(--ink);
  border-radius: var(--radius-sm);
}

.diagram-count {
  color: var(--muted);
  font-size: 0.875rem;
  font-weight: 600;
  padding: 4px 10px;
  background: var(--sunken);
  border-radius: var(--radius-field);
  margin-left: 8px;
}

.section-controls {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}

.btn-refresh-section {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  background: var(--surface);
  border: 1.5px solid var(--border);
  border-radius: 999px;
  color: var(--muted);
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
  position: relative;
  overflow: hidden;
}

.btn-refresh-section::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(10, 10, 10, 0.1), transparent);
  transition: left 0.5s;
}

.btn-refresh-section:hover:not(:disabled)::before {
  left: 100%;
}

.btn-refresh-section:hover:not(:disabled) {
  background: var(--bg);
  border-color: var(--ink);
  color: var(--ink);
  transform: translateY(-2px) rotate(180deg);
  box-shadow: 0 4px 12px rgba(10, 10, 10, 0.15);
}

.btn-refresh-section:active:not(:disabled) {
  transform: translateY(0) rotate(180deg);
}

.btn-refresh-section:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.btn-refresh-section .material-symbols-outlined {
  font-size: 20px;
  transition: transform 0.3s ease;
}

.btn-refresh-section:hover:not(:disabled) .material-symbols-outlined {
  transform: rotate(180deg);
}

.btn-generate-section {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 16px;
  background: var(--ink);
  color: var(--ink-text);
  border: none;
  border-radius: 999px;
  font-weight: 600;
  font-size: 0.875rem;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.2);
  position: relative;
  overflow: hidden;
}

.btn-generate-section::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.2), transparent);
  transition: left 0.5s;
}

.btn-generate-section:hover::before {
  left: 100%;
}

.btn-generate-section:hover {
  background: var(--ink);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}

.btn-generate-section:active {
  transform: translateY(0);
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.2);
}

.btn-generate-section .material-symbols-outlined {
  font-size: 18px;
}

.search-box {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 14px;
  color: var(--muted);
  font-size: 18px;
  z-index: 1;
  transition: color 0.3s ease;
}

.search-box:focus-within .search-icon {
  color: var(--ink);
}

.search-input {
  padding: 10px 12px 10px 40px;
  border: 1.5px solid var(--border);
  border-radius: var(--radius-field);
  font-size: 0.875rem;
  width: 280px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  background: var(--surface);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.search-input:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 4px rgba(10, 10, 10, 0.1), 0 4px 12px rgba(10, 10, 10, 0.15);
  transform: translateY(-1px);
}

.filter-controls {
  display: flex;
  gap: 8px;
}

/* Diagrams Scroll Container - FIXED */
.diagrams-scroll-container-wrapper {
  position: relative;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0;
}

.diagrams-scroll-container {
  position: relative;
  overflow-x: auto;
  padding-bottom: 8px;
  scrollbar-width: thin;
  scrollbar-color: #cbd5e1 #f1f5f9;
  flex: 1;
  min-width: 0;
}

.diagrams-scroll-container::-webkit-scrollbar {
  height: 10px;
}

.diagrams-scroll-container::-webkit-scrollbar-track {
  background: var(--sunken);
  border-radius: var(--radius-field);
}

.diagrams-scroll-container::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: var(--radius-field);
  border: 2px solid var(--border);
}

.diagrams-scroll-container::-webkit-scrollbar-thumb:hover {
  background: var(--muted);
}

.diagrams-scroll-content {
  display: flex;
  gap: 24px;
  min-width: min-content;
  padding: 4px 0; /* Add padding để không bị cắt border */
  animation: fadeIn 0.5s ease;
}

/* Diagram Cards */
.diagram-card {
  background: var(--surface);
  border-radius: var(--radius);
  overflow: hidden;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  cursor: pointer;
  border: 1px solid var(--border);
  min-width: 300px;
  max-width: 300px;
  flex-shrink: 0;
  position: relative;
}

.diagram-card::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--radius);
  padding: 2px;
  background: rgba(10, 10, 10, 0.06);
  -webkit-mask: #fff 0 0 content-box, #fff 0 0;
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  opacity: 0;
  transition: opacity 0.3s ease;
}

.diagram-card:hover::before {
  opacity: 1;
}

.diagram-card:hover {
  transform: translateY(-6px) scale(1.02);
  box-shadow: var(--shadow);
  border-color: var(--border-strong);
}

/* Diagram Preview với ảnh */
.diagram-preview {
  position: relative;
  width: 100%;
  height: 180px;
  background: var(--surface);
  overflow: hidden;
  border-bottom: 1px solid var(--border);
}

.preview-image {
  width: 100%;
  height: 100%;
  object-fit: contain;
  transition: opacity 0.3s ease;
  opacity: 0;
}

.preview-generator {
  width: 100%;
  height: 100%;
  position: relative;
}

.hidden-renderer {
  position: absolute;
  opacity: 0;
  pointer-events: none;
  width: 100%;
  height: 100%;
}

.generating-preview {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--muted);
  font-size: 0.875rem;
  font-weight: 500;
  background: var(--bg);
  animation: fadeIn 0.3s ease;
}

.generating-preview .loading-spinner-small {
  width: 24px;
  height: 24px;
  border: 3px solid var(--border);
  border-top: 3px solid var(--ink);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.1);
}

.diagram-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(10, 10, 10, 0.06);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  opacity: 0;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.diagram-card:hover .diagram-overlay {
  opacity: 1;
}

.diagram-info {
  padding: 20px;
  background: var(--surface);
}

.diagram-info h4 {
  margin: 0 0 10px 0;
  font-size: 1.1rem;
  font-weight: 700;
  background: var(--ink);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.diagram-description {
  margin: 0 0 16px 0;
  color: var(--muted);
  font-size: 0.875rem;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.diagram-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  padding: 12px;
  background: rgba(255, 255, 255, 0.6);
  border-radius: var(--radius-field);
  border: 1px solid rgba(226, 232, 240, 0.5);
}

.meta-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--muted);
  padding: 4px 8px;
  background: rgba(255, 255, 255, 0.8);
  border-radius: var(--radius-sm);
  transition: all 0.3s ease;
}

.meta-item:hover {
  background: rgba(255, 255, 255, 1);
  transform: translateY(-1px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
}

.meta-item .material-symbols-outlined {
  font-size: 16px;
}

/* Type Badges */
.diagram-type-badge,
.type-badge {
  padding: 6px 12px;
  border-radius: var(--radius-field);
  font-size: 0.75rem;
  font-weight: 600;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.1);
  transition: all 0.3s ease;
}

.type-usecase {
  background: var(--sunken);
  color: var(--ink);
}

.type-activity {
  background: var(--sunken);
  color: var(--success);
}

.type-sequence {
  background: var(--warning-soft);
  color: var(--danger);
}

.diagram-type-badge:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.diagram-stats {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.stat-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: var(--bg);
  border-radius: var(--radius-field);
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
  transition: all 0.3s ease;
  border: 1px solid rgba(226, 232, 240, 0.5);
}

.stat-badge:hover {
  background: var(--sunken);
  transform: translateY(-1px);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.stat-badge .material-symbols-outlined {
  font-size: 16px;
}

/* Empty Section */
.empty-section {
  grid-column: 1 / -1;
  width: 100%;
  text-align: center;
  padding: 48px 20px;
  min-width: 300px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--muted);
  animation: fadeInUp 0.6s ease;
}

.empty-icon {
  width: 100px;
  height: 100px;
  margin-bottom: 24px;
  background: var(--sunken);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
  animation: float 3s ease-in-out infinite;
  position: relative;
}

.empty-icon::before {
  content: '';
  position: absolute;
  inset: -2px;
  border-radius: 50%;
  background: var(--ink);
  opacity: 0.1;
  z-index: -1;
  animation: pulse 2s ease-in-out infinite;
}

@keyframes float {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-10px);
  }
}

@keyframes pulse {
  0%, 100% {
    transform: scale(1);
    opacity: 0.1;
  }
  50% {
    transform: scale(1.1);
    opacity: 0.2;
  }
}

.empty-icon .material-symbols-outlined {
  font-size: 48px;
  color: var(--muted);
  animation: spin 20s linear infinite;
}

.empty-section h4 {
  margin: 0 0 12px 0;
  color: var(--text);
  font-size: 1.25rem;
  font-weight: 700;
  background: var(--ink);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.empty-section p {
  margin: 0 0 24px 0;
  font-size: 0.9rem;
  color: var(--muted);
  max-width: 300px;
  line-height: 1.6;
}

.empty-section.loading-section {
  background: rgba(59, 130, 246, 0.05);
  border: 2px dashed var(--ink);
  border-radius: var(--radius-field);
  margin: 20px;
  min-height: 300px;
}

.empty-section.loading-section .loading-spinner {
  width: 48px;
  height: 48px;
  border: 4px solid var(--border);
  border-top-color: var(--ink);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 16px;
}

.empty-section.loading-section h4 {
  color: var(--ink);
  font-weight: 600;
}

.empty-section.loading-section p {
  color: var(--muted);
}

/* Modal Styles */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(2, 6, 23, 0.55);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 20px;
  animation: modalFade 0.2s ease;
}

@keyframes modalFade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.modal-overlay.large {
  padding: 40px;
}

.modal-content {
  background: var(--surface);
  border-radius: var(--radius);
  width: 90%;
  max-width: 500px;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  animation: modalSlideUp 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes modalSlideUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.modal-content.fullscreen {
  max-width: 1200px;
  width: 95%;
  height: 95vh;
  display: flex;
  flex-direction: column;
}

.modal-header {
  padding: 24px;
  border-bottom: 2px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--bg);
}

.modal-header h3 {
  font-size: 1.5rem;
  font-weight: 700;
  background: var(--ink);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin: 0;
}

.modal-actions-header {
  display: flex;
  gap: 12px;
  align-items: center;
}

.modal-body {
  padding: 20px;
}

.editor-body {
  flex: 1;
  padding: 0;
  overflow: hidden;
}

.editor-content {
  display: flex;
  height: 100%;
}

.editor-main {
  flex: 1;
  background: var(--bg);
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Form Styles */
.form-group {
  margin-bottom: 16px;
}

.form-group label {
  display: block;
  margin-bottom: 6px;
  font-weight: 500;
  color: var(--text);
  font-size: 0.875rem;
}

.form-group label.required:after {
  content: '*';
  color: var(--danger);
  margin-left: 4px;
}

.form-group input,
.form-group select,
.form-group textarea {
  width: 100%;
  padding: 10px 14px;
  border: 1.5px solid var(--border);
  border-radius: var(--radius-field);
  font-size: 0.875rem;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  background: var(--surface);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.form-group input:focus,
.form-group select:focus,
.form-group textarea:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 4px rgba(10, 10, 10, 0.1), 0 4px 12px rgba(10, 10, 10, 0.15);
  transform: translateY(-1px);
}

.form-group textarea {
  resize: vertical;
  min-height: 60px;
}

.modal-actions {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
  margin-top: 24px;
}

/* Loading States */
.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 100px 40px;
  color: var(--muted);
  background: var(--surface);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  animation: fadeInUp 0.5s ease;
}

.loading-spinner {
  width: 50px;
  height: 50px;
  border: 4px solid var(--border);
  border-top: 4px solid var(--ink);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 20px;
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.1);
}

.loading-spinner-small {
  width: 16px;
  height: 16px;
  border: 2px solid var(--border);
  border-top: 2px solid currentColor;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  display: inline-block;
}

@keyframes spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

/* Export Dropdown Styles */
.export-dropdown {
  position: relative;
  display: inline-block;
}

.export-toggle {
  z-index: 2;
}

.export-options {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-field);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
  z-index: 10;
  min-width: 160px;
  animation: slideDown 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  overflow: hidden;
}

.export-option {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 14px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
}

.export-option::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 0;
  background: rgba(10, 10, 10, 0.06);
  transition: width 0.3s ease;
}

.export-option:hover::before {
  width: 100%;
}

.export-option:hover {
  background: var(--bg);
  padding-left: 18px;
  color: var(--ink);
}

.export-option:first-child {
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
}

.export-option:last-child {
  border-radius: 0 0 var(--radius-sm) var(--radius-sm);
}

.export-option .material-symbols-outlined {
  font-size: 16px;
}

/* Field Help */
.field-help {
  color: var(--muted);
  font-size: 0.75rem;
  margin-top: 4px;
  font-style: italic;
}

.diagram-type-label {
  padding: 4px 8px;
  background: var(--sunken);
  border-radius: var(--radius-sm);
  font-size: 0.875rem;
  color: var(--muted);
  margin-right: 12px;
}

/* Scroll Arrows - FIXED POSITION */
.scroll-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 100;
  width: 44px;
  height: 44px;
  background: var(--surface);
  border: 1.5px solid var(--border);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  overflow: hidden;
  flex-shrink: 0;
}

.scroll-arrow::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(10, 10, 10, 0.1), transparent);
  transition: left 0.5s;
}

.scroll-arrow:hover:not(:disabled)::before {
  left: 100%;
}

.scroll-arrow:hover:not(:disabled) {
  background: var(--ink);
  border-color: var(--ink);
  box-shadow: var(--shadow);
  transform: translateY(-50%) scale(1.1);
}

.scroll-arrow:hover:not(:disabled) .material-symbols-outlined {
  color: white;
}

.scroll-arrow:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.scroll-arrow-left {
  left: -22px;
}

.scroll-arrow-right {
  right: -22px;
}

.scroll-arrow .material-symbols-outlined {
  font-size: 24px;
  color: var(--muted);
  transition: color 0.3s ease;
  position: relative;
  z-index: 1;
}

/* Diagram Generating Overlay - Giản dị */
.diagram-generating-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1000;
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-field);
  animation: fadeInOverlay 0.3s ease-in;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.15);
  border: 2px solid rgba(59, 130, 246, 0.3);
}

.generating-content {
  text-align: center;
  padding: 40px 30px;
  max-width: 350px;
}

.generating-spinner-wrapper {
  margin: 0 0 20px 0;
  display: flex;
  justify-content: center;
}

.generating-spinner {
  width: 50px;
  height: 50px;
  border: 4px solid rgba(59, 130, 246, 0.2);
  border-top-color: var(--ink);
  border-radius: 50%;
  animation: spinLarge 1s linear infinite;
}

.generating-content h3 {
  font-size: 18px;
  font-weight: 600;
  color: var(--ink);
  margin: 0;
}

.diagram-card.blurred {
  filter: blur(3px);
  opacity: 0.4;
  pointer-events: none;
  transition: all 0.3s ease;
}

@keyframes fadeInOverlay {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes spinLarge {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

/* Responsive Design */
@media (max-width: 768px) {
  .uml-management-view {
    padding: 16px;
  }

  .content-header {
    flex-direction: column;
    gap: 16px;
    align-items: flex-start;
  }

  .header-actions {
    width: 100%;
    justify-content: stretch;
    flex-wrap: wrap;
  }

  .btn-primary,
  .btn-secondary {
    flex: 1;
    justify-content: center;
    min-width: 120px;
  }


  .section-header {
    flex-direction: column;
    gap: 16px;
    align-items: flex-start;
  }

  .section-controls {
    width: 100%;
    flex-direction: column;
    gap: 12px;
  }

  .search-input {
    width: 100%;
  }

  .filter-controls {
    width: 100%;
    justify-content: space-between;
  }

  .diagram-card {
    min-width: 280px;
  }

  .modal-overlay.large {
    padding: 10px;
  }

  .modal-content.fullscreen {
    width: 100%;
    height: 100%;
    max-width: none;
    border-radius: 0;
  }

  .diagram-preview {
    height: 160px;
  }
  
  /* Adjust scroll arrows for mobile */
  .scroll-arrow-left {
    left: -18px;
  }
  
  .scroll-arrow-right {
    right: -18px;
  }
  
  .scroll-arrow {
    width: 36px;
    height: 36px;
  }
}

@media (max-width: 480px) {
  .diagram-preview {
    height: 140px;
  }

  .header-left h2 {
    font-size: 1.5rem;
  }

  .diagram-stats {
    flex-wrap: wrap;
  }

  .diagrams-scroll-content {
    gap: 12px;
  }

  .diagram-card {
    min-width: 260px;
  }
  
  .scroll-arrow-left {
    left: -16px;
  }
  
  .scroll-arrow-right {
    right: -16px;
  }
  
  .scroll-arrow {
    width: 32px;
    height: 32px;
  }
  
  .scroll-arrow .material-symbols-outlined {
    font-size: 20px;
  }
}

/* Filter Dropdown Styles */
.filter-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filter-dropdown {
  position: relative;
}

.filter-icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1.5px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
  position: relative;
  overflow: hidden;
}

.filter-icon-btn::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(10, 10, 10, 0.1), transparent);
  transition: left 0.5s;
}

.filter-icon-btn:hover::before {
  left: 100%;
}

.filter-icon-btn:hover {
  background: var(--bg);
  border-color: var(--ink);
  color: var(--ink);
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(10, 10, 10, 0.15);
}

.filter-icon-btn .material-symbols-outlined {
  font-size: 20px;
}

.filter-dropdown-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  min-width: 200px;
  max-width: 300px;
  max-height: 400px;
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-field);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
  z-index: 1000;
  animation: slideDown 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  backdrop-filter: blur(10px);
}

.filter-dropdown-menu::-webkit-scrollbar {
  width: 6px;
}

.filter-dropdown-menu::-webkit-scrollbar-track {
  background: var(--sunken);
  border-radius: var(--radius-sm);
}

.filter-dropdown-menu::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: var(--radius-sm);
}

.filter-dropdown-menu::-webkit-scrollbar-thumb:hover {
  background: var(--muted);
}

@keyframes slideDown {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.filter-option {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 12px 18px;
  border: none;
  background: var(--surface);
  color: var(--text);
  font-size: 0.875rem;
  text-align: left;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  border-left: 3px solid transparent;
}

.filter-option::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 0;
  background: var(--ink);
  transition: width 0.3s ease;
}

.filter-option:hover {
  background: var(--bg);
  padding-left: 20px;
}

.filter-option:hover::before {
  width: 3px;
}

.filter-option.active {
  background: var(--sunken);
  color: var(--ink);
  font-weight: 600;
  border-left-color: var(--ink);
  padding-left: 20px;
}

.filter-option.active::before {
  width: 3px;
}

.filter-option .material-symbols-outlined {
  font-size: 18px;
  color: inherit;
}
</style>