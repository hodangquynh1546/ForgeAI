<template>
  <div class="visualization-view">
    <div v-if="!item" class="empty-state">
      <span class="material-symbols-outlined empty-icon">dashboard</span>
      <p>Chọn một mục để hiển thị</p>
    </div>

    <div v-else class="visualization-content">
      <!-- Use Case Visualization -->
      <div v-if="itemType === 'usecase'" class="usecase-viz">
        <div class="viz-header">
          <h3>{{ item.name }}</h3>
          <div class="header-actions">
            <span class="badge">{{ priorityLabel(item.priority) }}</span>
            <button @click="editMode = !editMode" class="edit-btn">
              <span class="material-symbols-outlined">{{ editMode ? 'close' : 'edit' }}</span>
            </button>
          </div>
        </div>
        
        <div v-if="!editMode">
          <div class="viz-section">
            <h4>
              <span class="material-symbols-outlined">flag</span>
              Mục tiêu
              <button v-if="editingField !== 'goal'" @click.stop="startEditField('goal')" class="inline-edit-btn">
                <span class="material-symbols-outlined">edit</span>
              </button>
            </h4>
            <div v-if="editingField === 'goal'" class="inline-edit">
              <textarea v-model="editedItem.goal" class="form-textarea" rows="3" @blur="saveField" @keydown.ctrl.enter="saveField"></textarea>
              <div class="inline-edit-actions">
                <button @click="saveField" class="save-btn small">Lưu</button>
                <button @click="editingField = null" class="cancel-btn small">Huỷ</button>
              </div>
            </div>
            <p v-else>{{ item.goal || 'Chưa có mục tiêu' }}</p>
          </div>
          <div class="viz-section" v-if="item.description">
            <h4><span class="material-symbols-outlined">notes</span>Mô tả</h4>
            <p>{{ item.description }}</p>
          </div>
          <div class="viz-section" v-if="item.actor?.name">
            <h4><span class="material-symbols-outlined">person</span>Tác nhân</h4>
            <p>{{ item.actor.name }}</p>
          </div>
          <div class="viz-section" v-if="item.preconditions?.length">
            <h4><span class="material-symbols-outlined">rule</span>Tiền điều kiện</h4>
            <ul class="plain-list"><li v-for="(c, i) in item.preconditions" :key="i">{{ c }}</li></ul>
          </div>
          <div class="viz-section" v-if="item.main_flow?.length">
            <h4><span class="material-symbols-outlined">format_list_numbered</span>Luồng chính</h4>
            <ol class="flow-list">
              <li v-for="(st, i) in item.main_flow" :key="i">
                <strong v-if="st.actor">{{ st.actor }}:</strong> {{ st.action }}
                <span v-if="st.expected_result" class="flow-result">→ {{ st.expected_result }}</span>
              </li>
            </ol>
            <p class="viz-hint">Sửa luồng chính ở tab Use case.</p>
          </div>
          <div class="viz-section" v-if="item.role">
            <h4>
              <span class="material-symbols-outlined">person</span>
              Vai trò
              <button v-if="editingField !== 'role'" @click.stop="startEditField('role')" class="inline-edit-btn">
                <span class="material-symbols-outlined">edit</span>
              </button>
            </h4>
            <div v-if="editingField === 'role'" class="inline-edit">
              <input v-model="editedItem.role.name" type="text" class="form-input" @blur="saveField" />
              <div class="inline-edit-actions">
                <button @click="saveField" class="save-btn small">Lưu</button>
                <button @click="editingField = null" class="cancel-btn small">Huỷ</button>
              </div>
            </div>
            <p v-else>{{ item.role.name || item.role }}</p>
          </div>
          <div class="viz-section" v-if="item.tasks && item.tasks.length > 0">
            <h4>
              <span class="material-symbols-outlined">list</span>
              Công việc
              <button v-if="editingField !== 'tasks'" @click.stop="startEditField('tasks')" class="inline-edit-btn">
                <span class="material-symbols-outlined">edit</span>
              </button>
            </h4>
            <div v-if="editingField === 'tasks'" class="inline-edit">
              <textarea v-model="tasksText" class="form-textarea" rows="5" @blur="saveField" @keydown.ctrl.enter="saveField"></textarea>
              <div class="inline-edit-actions">
                <button @click="saveField" class="save-btn small">Lưu</button>
                <button @click="editingField = null" class="cancel-btn small">Huỷ</button>
              </div>
            </div>
            <ul v-else class="task-list">
              <li v-for="(task, idx) in item.tasks" :key="idx" class="task-item">
                <span>{{ task }}</span>
                <button @click.stop="removeListItem('tasks', idx)" class="task-remove" title="Xoá bước">
                  <span class="material-symbols-outlined">close</span>
                </button>
              </li>
              <li v-if="!item.tasks || item.tasks.length === 0" class="empty-list">Không có bước</li>
              <li>
                <button @click.stop="addListItem('tasks')" class="task-add">
                  <span class="material-symbols-outlined">add</span>
                  Thêm bước
                </button>
              </li>
            </ul>
          </div>
          <div class="viz-section">
            <h4>
              <span class="material-symbols-outlined">input</span>
              Đầu vào
              <button v-if="editingField !== 'inputs'" @click.stop="startEditField('inputs')" class="inline-edit-btn">
                <span class="material-symbols-outlined">edit</span>
              </button>
            </h4>
            <div v-if="editingField === 'inputs'" class="inline-edit">
              <input v-model="inputsText" type="text" class="form-input" placeholder="input1, input2, input3" @blur="saveField" />
              <div class="inline-edit-actions">
                <button @click="saveField" class="save-btn small">Lưu</button>
                <button @click="editingField = null" class="cancel-btn small">Huỷ</button>
              </div>
            </div>
            <div v-else class="tag-list">
              <span v-if="!editedItem.inputs?.length" class="empty-list">Không có đầu vào</span>
              <span v-for="(input, idx) in (editedItem.inputs || [])" :key="idx" class="tag">
                <span v-if="editingListItem !== `inputs-${idx}`">{{ ioName(input) }}</span>
                <input 
                  v-else
                  v-model="editedListItemValue"
                  @blur="saveListItem('inputs', idx)"
                  @keydown.enter="saveListItem('inputs', idx)"
                  @keydown.esc="cancelEditListItem"
                  class="tag-input"
                  @click.stop
                />
                <button 
                  v-if="editingListItem !== `inputs-${idx}`"
                  @click.stop="editListItem('inputs', idx, ioName(input))" 
                  class="tag-edit"
                  title="Sửa"
                >
                  <span class="material-symbols-outlined">edit</span>
                </button>
                <button @click.stop="removeListItem('inputs', idx)" class="tag-remove" title="Gỡ">×</button>
              </span>
              <button @click.stop="addListItem('inputs')" class="tag-add">+ Thêm</button>
            </div>
          </div>
          <div class="viz-section">
            <h4>
              <span class="material-symbols-outlined">output</span>
              Đầu ra
              <button v-if="editingField !== 'outputs'" @click.stop="startEditField('outputs')" class="inline-edit-btn">
                <span class="material-symbols-outlined">edit</span>
              </button>
            </h4>
            <div v-if="editingField === 'outputs'" class="inline-edit">
              <input v-model="outputsText" type="text" class="form-input" placeholder="output1, output2, output3" @blur="saveField" />
              <div class="inline-edit-actions">
                <button @click="saveField" class="save-btn small">Lưu</button>
                <button @click="editingField = null" class="cancel-btn small">Huỷ</button>
              </div>
            </div>
            <div v-else class="tag-list">
              <span v-if="!editedItem.outputs?.length" class="empty-list">Không có đầu ra</span>
              <span v-for="(output, idx) in (editedItem.outputs || [])" :key="idx" class="tag">
                <span v-if="editingListItem !== `outputs-${idx}`">{{ ioName(output) }}</span>
                <input 
                  v-else
                  v-model="editedListItemValue"
                  @blur="saveListItem('outputs', idx)"
                  @keydown.enter="saveListItem('outputs', idx)"
                  @keydown.esc="cancelEditListItem"
                  class="tag-input"
                  @click.stop
                />
                <button 
                  v-if="editingListItem !== `outputs-${idx}`"
                  @click.stop="editListItem('outputs', idx, ioName(output))" 
                  class="tag-edit"
                  title="Sửa"
                >
                  <span class="material-symbols-outlined">edit</span>
                </button>
                <button @click.stop="removeListItem('outputs', idx)" class="tag-remove" title="Gỡ">×</button>
              </span>
              <button @click.stop="addListItem('outputs')" class="tag-add">+ Thêm</button>
            </div>
          </div>
        </div>
        
        <div v-else class="edit-section">
          <div class="form-group">
            <label>Tên</label>
            <input v-model="editedItem.name" type="text" class="form-input" />
          </div>
          <div class="form-group">
            <label>Mục tiêu</label>
            <textarea v-model="editedItem.goal" class="form-textarea" rows="3"></textarea>
          </div>
          <div class="form-group">
            <label>Độ ưu tiên</label>
            <select v-model="editedItem.priority" class="form-input">
              <option value="low">Thấp</option>
              <option value="medium">Trung bình</option>
              <option value="high">Cao</option>
            </select>
          </div>
          <div class="form-group">
            <label>Vai trò</label>
            <input v-model="editedItem.role.name" type="text" class="form-input" placeholder="Tên vai trò" />
          </div>
          <div class="form-group">
            <label>Các bước (mỗi dòng một bước)</label>
            <textarea v-model="tasksText" class="form-textarea" rows="5" placeholder="Bước 1&#10;Bước 2&#10;Bước 3"></textarea>
          </div>
          <div class="form-group">
            <label>Đầu vào (cách nhau bằng dấu phẩy)</label>
            <input v-model="inputsText" type="text" class="form-input" placeholder="input1, input2, input3" />
          </div>
          <div class="form-group">
            <label>Đầu ra (cách nhau bằng dấu phẩy)</label>
            <input v-model="outputsText" type="text" class="form-input" placeholder="output1, output2, output3" />
          </div>
          <div class="action-buttons">
            <button @click="saveChanges" class="save-btn">
              <span class="material-symbols-outlined">save</span>
              Lưu thay đổi
            </button>
            <button @click="cancelEdit" class="cancel-btn">
              <span class="material-symbols-outlined">close</span>
              Huỷ
            </button>
          </div>
        </div>
      </div>

      <!-- Test Case Visualization -->
      <div v-else-if="itemType === 'testcase'" class="testcase-viz">
        <div class="viz-header">
          <h3>{{ item.title }}</h3>
          <div class="header-actions">
            <span class="badge" :class="item.test_type">{{ $testType(item.test_type) }}</span>
            <button @click="editMode = !editMode" class="edit-btn">
              <span class="material-symbols-outlined">{{ editMode ? 'close' : 'edit' }}</span>
            </button>
          </div>
        </div>
        
        <div v-if="!editMode">
          <div class="viz-section" v-if="item.description">
            <h4>
              <span class="material-symbols-outlined">description</span>
              Mô tả
              <button v-if="editingField !== 'description'" @click.stop="startEditField('description')" class="inline-edit-btn">
                <span class="material-symbols-outlined">edit</span>
              </button>
            </h4>
            <div v-if="editingField === 'description'" class="inline-edit">
              <textarea v-model="editedItem.description" class="form-textarea" rows="3" @blur="saveField" @keydown.ctrl.enter="saveField"></textarea>
              <div class="inline-edit-actions">
                <button @click="saveField" class="save-btn small">Lưu</button>
                <button @click="editingField = null" class="cancel-btn small">Huỷ</button>
              </div>
            </div>
            <p v-else>{{ item.description }}</p>
          </div>
          <div class="viz-section">
            <h4>
              <span class="material-symbols-outlined">play_arrow</span>
              Các bước
              <button v-if="editingField !== 'steps'" @click.stop="startEditField('steps')" class="inline-edit-btn">
                <span class="material-symbols-outlined">edit</span>
              </button>
            </h4>
            <div v-if="editingField === 'steps'" class="inline-edit">
              <textarea v-model="stepsText" class="form-textarea" rows="5" @blur="saveField" @keydown.ctrl.enter="saveField"></textarea>
              <div class="inline-edit-actions">
                <button @click="saveField" class="save-btn small">Lưu</button>
                <button @click="editingField = null" class="cancel-btn small">Huỷ</button>
              </div>
            </div>
            <ol v-else class="step-list">
              <li v-if="!editedItem.steps?.length" class="empty-list">Không có bước</li>
              <li v-for="(step, idx) in (editedItem.steps || [])" :key="idx" class="step-item">
                <strong>{{ step.step_number || idx + 1 }}.</strong> 
                <span v-if="editingListItem !== `steps-${idx}`">{{ step.action || step }}</span>
                <input 
                  v-else
                  v-model="editedListItemValue"
                  @blur="saveStepItem(idx)"
                  @keydown.enter="saveStepItem(idx)"
                  @keydown.esc="cancelEditListItem"
                  class="step-input"
                  @click.stop
                />
                <button 
                  v-if="editingListItem !== `steps-${idx}`"
                  @click.stop="editStepItem(idx, step)" 
                  class="step-edit"
                  title="Sửa bước"
                >
                  <span class="material-symbols-outlined">edit</span>
                </button>
                <button @click.stop="removeStepItem(idx)" class="step-remove" title="Xoá bước">
                  <span class="material-symbols-outlined">close</span>
                </button>
              </li>
              <li>
                <button @click.stop="addStepItem" class="step-add">
                  <span class="material-symbols-outlined">add</span>
                  Thêm bước
                </button>
              </li>
            </ol>
          </div>
          <div class="viz-section" v-if="item.expected_result">
            <h4>
              <span class="material-symbols-outlined">check_circle</span>
              Kết quả mong đợi
              <button v-if="editingField !== 'expected_result'" @click.stop="startEditField('expected_result')" class="inline-edit-btn">
                <span class="material-symbols-outlined">edit</span>
              </button>
            </h4>
            <div v-if="editingField === 'expected_result'" class="inline-edit">
              <textarea v-model="editedItem.expected_result" class="form-textarea" rows="3" @blur="saveField" @keydown.ctrl.enter="saveField"></textarea>
              <div class="inline-edit-actions">
                <button @click="saveField" class="save-btn small">Lưu</button>
                <button @click="editingField = null" class="cancel-btn small">Huỷ</button>
              </div>
            </div>
            <p v-else>{{ item.expected_result }}</p>
          </div>
        </div>
        
        <div v-else class="edit-section">
          <div class="form-group">
            <label>Tiêu đề</label>
            <input v-model="editedItem.title" type="text" class="form-input" />
          </div>
          <div class="form-group">
            <label>Mô tả</label>
            <textarea v-model="editedItem.description" class="form-textarea" rows="3"></textarea>
          </div>
          <div class="form-group">
            <label>Loại kiểm thử</label>
            <select v-model="editedItem.test_type" class="form-input">
              <option value="functional">Chức năng</option>
              <option value="integration">Tích hợp</option>
              <option value="unit">Đơn vị</option>
              <option value="e2e">E2E</option>
            </select>
          </div>
          <div class="form-group">
            <label>Các bước (định dạng JSON hoặc mỗi dòng một bước)</label>
            <textarea v-model="stepsText" class="form-textarea" rows="5" placeholder='[{"step_number": 1, "action": "Step 1"}, ...]'></textarea>
          </div>
          <div class="form-group">
            <label>Kết quả mong đợi</label>
            <textarea v-model="editedItem.expected_result" class="form-textarea" rows="3"></textarea>
          </div>
          <div class="action-buttons">
            <button @click="saveChanges" class="save-btn">
              <span class="material-symbols-outlined">save</span>
              Lưu thay đổi
            </button>
            <button @click="cancelEdit" class="cancel-btn">
              <span class="material-symbols-outlined">close</span>
              Huỷ
            </button>
          </div>
        </div>
      </div>

      <!-- Database Table Visualization -->
      <div v-else-if="itemType === 'table'" class="table-viz">
        <div class="viz-header">
          <h3>{{ item.name }}</h3>
          <div class="header-actions">
            <button @click="editMode = !editMode" class="edit-btn">
              <span class="material-symbols-outlined">{{ editMode ? 'close' : 'edit' }}</span>
            </button>
            <button @click="addColumn" class="add-btn">
              <span class="material-symbols-outlined">add</span>
              Thêm cột
            </button>
          </div>
        </div>
        
        <div v-if="!editMode">
          <div class="viz-section" v-if="item.description">
            <h4>
              <span class="material-symbols-outlined">description</span>
              Mô tả
              <button v-if="editingField !== 'description'" @click.stop="startEditField('description')" class="inline-edit-btn">
                <span class="material-symbols-outlined">edit</span>
              </button>
            </h4>
            <div v-if="editingField === 'description'" class="inline-edit">
              <textarea v-model="editedItem.description" class="form-textarea" rows="2" @blur="saveField" @keydown.ctrl.enter="saveField"></textarea>
              <div class="inline-edit-actions">
                <button @click="saveField" class="save-btn small">Lưu</button>
                <button @click="editingField = null" class="cancel-btn small">Huỷ</button>
              </div>
            </div>
            <p v-else>{{ item.description || 'Chưa có mô tả' }}</p>
          </div>
          
          <div class="viz-section">
            <div class="section-header">
              <h4>
                <span class="material-symbols-outlined">view_column</span>
                Cột ({{ item.columns?.length || 0 }})
              </h4>
            </div>
            <div v-if="!item.columns || item.columns.length === 0" class="empty-list">Không có cột</div>
            <table v-else class="columns-table">
              <thead>
                <tr>
                  <th>Tên</th>
                  <th>Loại</th>
                  <th>Cho phép rỗng</th>
                  <th>Khoá chính</th>
                  <th>Khoá ngoại</th>
                  <th>Tham chiếu</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(col, idx) in item.columns" :key="idx" class="column-row">
                  <td><code>{{ col.name }}</code></td>
                  <td><code>{{ col.type }}{{ col.length ? `(${col.length})` : '' }}</code></td>
                  <td>
                    <span class="material-symbols-outlined" :class="{ 'text-success': col.nullable, 'text-error': !col.nullable }">
                      {{ col.nullable ? 'check' : 'close' }}
                    </span>
                  </td>
                  <td>
                    <span v-if="col.is_primary_key" class="badge primary">PK</span>
                    <span v-else class="text-muted">-</span>
                  </td>
                  <td>
                    <span v-if="col.is_foreign_key" class="badge foreign">FK</span>
                    <span v-else class="text-muted">-</span>
                  </td>
                  <td>
                    <code v-if="col.references">{{ col.references }}</code>
                    <span v-else class="text-muted">-</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        
        <div v-if="editMode" class="edit-section">
          <div class="form-group">
            <label>Tên bảng</label>
            <input v-model="editedItem.name" type="text" class="form-input" />
          </div>
          <div class="form-group">
            <label>Mô tả</label>
            <textarea v-model="editedItem.description" class="form-textarea" rows="2"></textarea>
          </div>
        </div>
        
        <div class="viz-section" v-if="editMode && item.columns && item.columns.length > 0">
          <div class="section-header">
            <h4>
              <span class="material-symbols-outlined">view_column</span>
              Cột
            </h4>
            <button v-if="editMode" @click="addColumn" class="icon-btn">
              <span class="material-symbols-outlined">add</span>
            </button>
          </div>
          <table class="columns-table">
            <thead>
              <tr>
                <th>Tên</th>
                <th>Loại</th>
                <th>Cho phép rỗng</th>
                <th>Khoá</th>
                <th v-if="editMode">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(col, idx) in item.columns" :key="idx" @click="editMode && editColumn(col, idx)" :class="{ 'editable': editMode }">
                <td>
                  <span v-if="!editMode || editingColumnIdx !== idx">{{ col.name }}</span>
                  <input v-else v-model="editingColumn.name" class="inline-input" />
                </td>
                <td>
                  <code v-if="!editMode || editingColumnIdx !== idx">{{ col.type }}</code>
                  <select v-else v-model="editingColumn.type" class="inline-select">
                    <option>VARCHAR</option>
                    <option>INT</option>
                    <option>BIGINT</option>
                    <option>BOOLEAN</option>
                    <option>DATE</option>
                    <option>DATETIME</option>
                    <option>TEXT</option>
                  </select>
                </td>
                <td>
                  <span class="material-symbols-outlined" v-if="!editMode && col.nullable">check</span>
                  <span class="material-symbols-outlined" v-else-if="!editMode">close</span>
                  <input v-else type="checkbox" v-model="editingColumn.nullable" />
                </td>
                <td>
                  <span v-if="col.is_primary_key" class="badge primary">PK</span>
                  <span v-if="col.is_foreign_key" class="badge foreign">FK</span>
                  <div v-if="editMode && editingColumnIdx === idx" class="key-options">
                    <label><input type="checkbox" v-model="editingColumn.is_primary_key" /> PK</label>
                    <label><input type="checkbox" v-model="editingColumn.is_foreign_key" /> FK</label>
                  </div>
                </td>
                <td v-if="editMode">
                  <button @click.stop="saveColumn(idx)" class="icon-btn small">
                    <span class="material-symbols-outlined">check</span>
                  </button>
                  <button @click.stop="deleteColumn(idx)" class="icon-btn small">
                    <span class="material-symbols-outlined">delete</span>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        
        <div v-if="editMode" class="action-buttons">
          <button @click="saveChanges" class="save-btn">
            <span class="material-symbols-outlined">save</span>
            Lưu thay đổi
          </button>
          <button @click="cancelEdit" class="cancel-btn">
            <span class="material-symbols-outlined">close</span>
            Huỷ
          </button>
        </div>
      </div>
      
      <!-- Column Visualization -->
      <div v-else-if="itemType === 'column'" class="column-viz">
        <div class="viz-header">
          <h3>{{ item.name }}</h3>
          <button @click="editMode = !editMode" class="edit-btn">
            <span class="material-symbols-outlined">{{ editMode ? 'close' : 'edit' }}</span>
          </button>
        </div>
        <div v-if="!editMode" class="viz-section">
          <div class="info-grid">
            <div class="info-item">
              <span class="label">Loại:</span>
              <code>{{ item.type }}</code>
            </div>
            <div class="info-item">
              <span class="label">Cho phép rỗng:</span>
              <span class="material-symbols-outlined">{{ item.nullable ? 'check' : 'close' }}</span>
            </div>
            <div class="info-item" v-if="item.is_primary_key">
              <span class="badge primary">Khoá chính</span>
            </div>
            <div class="info-item" v-if="item.is_foreign_key">
              <span class="badge foreign">Khoá ngoại</span>
            </div>
          </div>
        </div>
        <div v-else class="edit-section">
          <div class="form-group">
            <label>Tên cột</label>
            <input v-model="editedItem.name" type="text" class="form-input" />
          </div>
          <div class="form-group">
            <label>Loại</label>
            <select v-model="editedItem.type" class="form-input">
              <option>VARCHAR</option>
              <option>INT</option>
              <option>BIGINT</option>
              <option>BOOLEAN</option>
              <option>DATE</option>
              <option>DATETIME</option>
              <option>TEXT</option>
            </select>
          </div>
          <div class="form-group">
            <label>
              <input type="checkbox" v-model="editedItem.nullable" />
              Cho phép rỗng
            </label>
          </div>
          <div class="form-group">
            <label>
              <input type="checkbox" v-model="editedItem.is_primary_key" />
              Khoá chính
            </label>
          </div>
          <div class="form-group">
            <label>
              <input type="checkbox" v-model="editedItem.is_foreign_key" />
              Khoá ngoại
            </label>
          </div>
          <div class="action-buttons">
            <button @click="saveChanges" class="save-btn">
              <span class="material-symbols-outlined">save</span>
              Lưu
            </button>
            <button @click="cancelEdit" class="cancel-btn">
              <span class="material-symbols-outlined">close</span>
              Huỷ
            </button>
          </div>
        </div>
      </div>

      <!-- Default JSON View -->
      <div v-else class="json-viz">
        <div class="viz-header">
          <h3>{{ item.name || item.title || 'Chi tiết mục' }}</h3>
        </div>
        <pre class="json-preview">{{ JSON.stringify(item, null, 2) }}</pre>
      </div>
    </div>
  </div>
</template>

<script setup>
import { appAlert, appConfirm } from '@/utils/dialog'
import { priorityLabel } from '@/utils/fieldLabels'
import { ref, watch, computed } from 'vue'
import { updateTableInDatabase, getDatabaseById, usecaseApi } from '@/api/project'
import { updateTestCase } from '@/api/testcase'

const props = defineProps({
  item: {
    type: Object,
    default: null
  },
  itemType: {
    type: String,
    default: null
  },
  projectId: {
    type: String,
    default: null
  },
  versionId: {
    type: String,
    default: null
  }
})

const emit = defineEmits(['item-updated', 'refresh-requested'])

const editMode = ref(false)
const editingField = ref(null) // Track which field is being edited
const editedItem = ref({})
const editingColumnIdx = ref(-1)
const editingColumn = ref({})
const editingListItem = ref(null) // Track which list item is being edited (e.g., 'inputs-0', 'outputs-1')
const editedListItemValue = ref('') // Value being edited for list item

// inputs/outputs của use case là { name, type, required }; bản cũ có thể là chuỗi.
const ioName = (x) => (typeof x === 'string' ? x : x?.name ?? '')
const toIo = (list, prev = []) => (list || [])
  .map((x) => (typeof x === 'string' ? x.trim() : x))
  .filter((x) => (typeof x === 'string' ? x : x?.name))
  .map((x) => (typeof x === 'string' ? (prev.find((p) => ioName(p) === x && typeof p === 'object') ?? { name: x, type: 'string', required: true }) : x))
const clone = (v) => JSON.parse(JSON.stringify(v ?? {}))

// Computed properties for usecase/testcase editing
const tasksText = computed({
  get: () => editedItem.value.tasks ? editedItem.value.tasks.join('\n') : '',
  set: (val) => {
    editedItem.value.tasks = val.split('\n').filter(t => t.trim())
  }
})

const inputsText = computed({
  get: () => (editedItem.value.inputs || []).map(ioName).join(', '),
  set: (val) => {
    editedItem.value.inputs = toIo(val.split(','), editedItem.value.inputs)
  }
})

const outputsText = computed({
  get: () => (editedItem.value.outputs || []).map(ioName).join(', '),
  set: (val) => {
    editedItem.value.outputs = toIo(val.split(','), editedItem.value.outputs)
  }
})

const stepsText = computed({
  get: () => {
    if (!editedItem.value.steps) return ''
    try {
      return JSON.stringify(editedItem.value.steps, null, 2)
    } catch {
      return editedItem.value.steps.map((s, i) => `${i + 1}. ${s.action || s}`).join('\n')
    }
  },
  set: (val) => {
    try {
      editedItem.value.steps = JSON.parse(val)
    } catch {
      // Parse as simple text lines
      editedItem.value.steps = val.split('\n')
        .filter(s => s.trim())
        .map((s, i) => ({
          step_number: i + 1,
          action: s.replace(/^\d+\.\s*/, '').trim()
        }))
    }
  }
})

// Watch for item changes
watch(() => props.item, (newItem) => {
  if (newItem) {
    // Bản sao sâu: sửa tại chỗ không được đụng vào mảng của dữ liệu gốc khi chưa lưu
    editedItem.value = clone(newItem)
    // Ensure role is an object
    if (props.itemType === 'usecase' && typeof editedItem.value.role === 'string') {
      editedItem.value.role = { name: editedItem.value.role }
    }
  }
}, { immediate: true, deep: true })

const addColumn = () => {
  if (!props.item.columns) {
    editedItem.value.columns = []
  }
  editedItem.value.columns.push({
    name: 'new_column',
    type: 'VARCHAR',
    nullable: true,
    is_primary_key: false,
    is_foreign_key: false
  })
  editingColumnIdx.value = editedItem.value.columns.length - 1
  editingColumn.value = { ...editedItem.value.columns[editingColumnIdx.value] }
}

const editColumn = (col, idx) => {
  editingColumnIdx.value = idx
  editingColumn.value = { ...col }
}

const saveColumn = (idx) => {
  if (editingColumn.value.name) {
    editedItem.value.columns[idx] = { ...editingColumn.value }
    editingColumnIdx.value = -1
    editingColumn.value = {}
  }
}

const deleteColumn = async (idx) => {
  if (await appConfirm('Xoá cột này?')) {
    editedItem.value.columns.splice(idx, 1)
    editingColumnIdx.value = -1
  }
}

const saveChanges = async () => {
  try {
    if (props.itemType === 'usecase' && props.versionId) {
      // Backend tìm use case theo _id trong phiên bản (Usecase.findOne({ _id, version_id }))
      const usecaseId = props.item._id || props.item.id
      if (!usecaseId) throw new Error('Không tìm thấy mã use case')
      await usecaseApi.updateUsecase(props.versionId, usecaseId, editedItem.value)
      emit('item-updated', editedItem.value, props.itemType)
      emit('refresh-requested')
      editMode.value = false
    } else if (props.itemType === 'testcase' && props.item._id) {
      // Save testcase changes
      await updateTestCase(props.item._id, editedItem.value)
      emit('item-updated', editedItem.value, props.itemType)
      emit('refresh-requested')
      editMode.value = false
    } else if (props.itemType === 'table' && props.item.databaseId) {
      // Save table changes
      const originalTableName = props.item.name
      const tableData = {
        name: editedItem.value.name,
        description: editedItem.value.description,
        columns: editedItem.value.columns.map((col) => ({
          ...col,
          // Ensure primary_key_order for composite keys
          primary_key_order: col.is_primary_key && !col.primary_key_order 
            ? (editedItem.value.columns.filter(c => c.is_primary_key).indexOf(col) + 1)
            : col.primary_key_order
        }))
      }
      
      await updateTableInDatabase(
        props.item.databaseId,
        originalTableName,
        tableData
      )
      emit('item-updated', editedItem.value, props.itemType)
      emit('refresh-requested')
    } else if (props.itemType === 'column' && props.item.databaseId && props.item.tableName) {
      // For column, we need to load parent table and update it
      try {
        const dbRes = await getDatabaseById(props.item.databaseId)
        const db = dbRes.data?.data || dbRes.data
        const table = db.tables?.find(t => t.name === props.item.tableName)
        
        if (table) {
          // Update the column in the table
          const columnIndex = table.columns.findIndex(c => c.name === props.item.name)
          if (columnIndex >= 0) {
            table.columns[columnIndex] = { ...editedItem.value }
          } else {
            // Column not found, add it
            table.columns.push({ ...editedItem.value })
          }
          
          // Save the updated table
          await updateTableInDatabase(
            props.item.databaseId,
            props.item.tableName,
            {
              name: table.name,
              description: table.description,
              columns: table.columns
            }
          )
          emit('item-updated', editedItem.value, props.itemType)
          emit('refresh-requested')
        }
      } catch (error) {
        console.error('Error saving column:', error)
        appAlert('Lưu cột thất bại:' + (error.response?.data?.message || error.message))
      }
    } else {
      // For other types, just emit
      emit('item-updated', editedItem.value, props.itemType)
    }
    editMode.value = false
    editingColumnIdx.value = -1
  } catch (error) {
    console.error('Error saving changes:', error)
    appAlert('Lưu thay đổi thất bại:' + (error.response?.data?.message || error.message))
  }
}

const cancelEdit = () => {
  editedItem.value = clone(props.item)
  editMode.value = false
  editingField.value = null
  editingColumnIdx.value = -1
}

const startEditField = (fieldName) => {
  editingField.value = fieldName
  if (fieldName === 'tasks') {
    // Initialize tasksText
    tasksText.value = editedItem.value.tasks ? editedItem.value.tasks.join('\n') : ''
  }
}

// Lưu mục đang xem (sửa một trường hoặc một phần tử danh sách). Trả về false nếu lỗi.
const persist = async () => {
  try {
    if (props.itemType === 'usecase' && props.versionId) {
      // Backend tìm use case theo _id trong phiên bản (Usecase.findOne({ _id, version_id }))
      const usecaseId = props.item._id || props.item.id
      if (!usecaseId) throw new Error('Không tìm thấy mã use case')
      const data = { ...editedItem.value, inputs: toIo(editedItem.value.inputs), outputs: toIo(editedItem.value.outputs) }
      await usecaseApi.updateUsecase(props.versionId, usecaseId, data)
      emit('item-updated', data, props.itemType)
      emit('refresh-requested')
    } else if (props.itemType === 'testcase' && props.item._id) {
      await updateTestCase(props.item._id, editedItem.value)
      emit('item-updated', editedItem.value, props.itemType)
      emit('refresh-requested')
    }
    return true
  } catch (error) {
    console.error('Error saving field:', error)
    const errorMsg = error.response?.data?.message || error.response?.data?.error || error.message
    appAlert('Lưu thay đổi thất bại: ' + errorMsg)
    editedItem.value = clone(props.item)
    return false
  }
}

const saveField = async () => {
  if (!editingField.value) return
  if (await persist()) editingField.value = null
}

const addListItem = (fieldName) => {
  if (!editedItem.value[fieldName]) {
    editedItem.value[fieldName] = []
  }
  const newIndex = editedItem.value[fieldName].length
  editedItem.value[fieldName].push('')
  // Start editing the new item immediately
  editListItem(fieldName, newIndex, '')
}

// For tasks, we need to handle differently since they're strings, not objects
const saveListItem = async (fieldName, index) => {
  if (editedListItemValue.value.trim()) {
    if (!editedItem.value[fieldName]) {
      editedItem.value[fieldName] = []
    }
    const v = editedListItemValue.value.trim()
    const cur = editedItem.value[fieldName][index]
    editedItem.value[fieldName][index] = cur && typeof cur === 'object' ? { ...cur, name: v } : v
    await persist()
  } else if (editedItem.value[fieldName]?.[index] === '') {
    // Bỏ phần tử rỗng vừa thêm mà không nhập gì
    editedItem.value[fieldName].splice(index, 1)
  }
  cancelEditListItem()
}

const editListItem = (fieldName, index, currentValue) => {
  editingListItem.value = `${fieldName}-${index}`
  editedListItemValue.value = currentValue
  // Focus the input after it's rendered
  setTimeout(() => {
    const input = document.querySelector('.tag-input')
    if (input) input.focus()
  }, 0)
}

const cancelEditListItem = () => {
  editingListItem.value = null
  editedListItemValue.value = ''
}

const removeListItem = async (fieldName, index) => {
  if (editedItem.value[fieldName]) {
    editedItem.value[fieldName].splice(index, 1)
    await persist()
  }
}

// Testcase step management
const editStepItem = (index, step) => {
  editingListItem.value = `steps-${index}`
  editedListItemValue.value = step.action || step
  setTimeout(() => {
    const input = document.querySelector('.step-input')
    if (input) input.focus()
  }, 0)
}

const saveStepItem = async (index) => {
  if (editedListItemValue.value.trim()) {
    if (!editedItem.value.steps) {
      editedItem.value.steps = []
    }
    const step = editedItem.value.steps[index]
    if (typeof step === 'object' && step !== null) {
      step.action = editedListItemValue.value.trim()
    } else {
      editedItem.value.steps[index] = {
        step_number: index + 1,
        action: editedListItemValue.value.trim()
      }
    }
    await persist()
  }
  cancelEditListItem()
}

const removeStepItem = async (index) => {
  if (editedItem.value.steps) {
    editedItem.value.steps.splice(index, 1)
    // Renumber steps
    editedItem.value.steps.forEach((step, idx) => {
      if (typeof step === 'object' && step !== null) {
        step.step_number = idx + 1
      }
    })
    await persist()
  }
}

const addStepItem = () => {
  if (!editedItem.value.steps) {
    editedItem.value.steps = []
  }
  const newIndex = editedItem.value.steps.length
  editedItem.value.steps.push({
    step_number: newIndex + 1,
    action: ''
  })
  editStepItem(newIndex, { action: '' })
}
</script>

<style scoped>
.visualization-view {
  height: 100%;
  overflow-y: auto;
  padding: 16px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--muted);
}

.empty-icon {
  font-size: 64px;
  margin-bottom: 16px;
  opacity: 0.5;
}

.visualization-content {
  max-width: 100%;
}

.viz-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 2px solid var(--border);
}

.viz-header h3 {
  margin: 0;
  font-size: 20px;
  color: var(--muted);
}

.badge {
  padding: 4px 12px;
  border-radius: var(--radius-field);
  font-size: 12px;
  font-weight: 500;
  background: var(--surface);
  color: var(--muted);
}

.badge.primary {
  background: var(--ink);
  color: var(--ink-text);
}

.badge.foreign {
  background: var(--ink);
  color: var(--ink-text);
}

.viz-section {
  margin-bottom: 24px;
}

.viz-section h4 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px 0;
  font-size: 16px;
  color: var(--muted);
}

.viz-section h4 .material-symbols-outlined {
  font-size: 20px;
}

.viz-section p {
  margin: 0;
  color: var(--muted);
  line-height: 1.6;
}

.task-list,
.step-list {
  margin: 0;
  padding-left: 24px;
  color: var(--muted);
}

.task-list li,
.step-list li {
  margin-bottom: 8px;
  line-height: 1.6;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tag {
  padding: 4px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--muted);
}

.columns-table {
  width: 100%;
  border-collapse: collapse;
  background: var(--surface);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.columns-table thead {
  background: var(--surface);
}

.columns-table th {
  padding: 12px;
  text-align: left;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
  border-bottom: 2px solid var(--border);
}

.columns-table td {
  padding: 12px;
  font-size: 13px;
  color: var(--muted);
  border-bottom: 1px solid var(--border);
}

.columns-table code {
  background: var(--surface);
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  font-family: 'Consolas', 'Monaco', monospace;
}

.json-preview {
  background: var(--surface);
  padding: 16px;
  border-radius: var(--radius-sm);
  overflow-x: auto;
  font-family: 'Consolas', 'Monaco', monospace;
  font-size: 13px;
  line-height: 1.5;
  color: var(--muted);
}

.header-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.edit-btn,
.add-btn {
  background: var(--ink);
  border: none;
  color: var(--ink-text);
  padding: 6px 12px;
  border-radius: 999px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.edit-btn:hover,
.add-btn:hover {
  background: var(--sunken);
}

.edit-section {
  margin-bottom: 24px;
  padding: 16px;
  background: var(--surface);
  border-radius: var(--radius-sm);
}

.form-group {
  margin-bottom: 16px;
}

.form-group label {
  display: block;
  margin-bottom: 6px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 500;
}

.form-input,
.form-textarea {
  width: 100%;
  padding: 8px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--muted);
  font-size: 13px;
}

.form-input:focus,
.form-textarea:focus {
  outline: none;
  border-color: var(--border);
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.icon-btn {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--muted);
  padding: 4px 8px;
  border-radius: 999px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn:hover {
  background: var(--sunken);
}

.icon-btn.small {
  padding: 2px 4px;
}

.icon-btn .material-symbols-outlined {
  font-size: 16px;
}

.columns-table tr.editable {
  cursor: pointer;
}

.columns-table tr.editable:hover {
  background: var(--sunken);
}

.inline-input,
.inline-select {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 4px 8px;
  color: var(--muted);
  font-size: 13px;
  width: 100%;
}

.key-options {
  display: flex;
  gap: 12px;
}

.key-options label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}

.action-buttons {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}

.save-btn,
.cancel-btn {
  padding: 8px 16px;
  border: none;
  border-radius: 999px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.save-btn {
  background: var(--ink);
  color: var(--ink-text);
}

.save-btn:hover {
  background: var(--sunken);
}

.cancel-btn {
  background: var(--danger);
  color: white;
}

.cancel-btn:hover {
  background: var(--danger);
}

.column-viz .info-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}

.info-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.info-item .label {
  color: var(--muted);
  font-size: 13px;
}

.info-item code {
  background: var(--surface);
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  font-family: 'Consolas', 'Monaco', monospace;
}

.editable-field {
  cursor: pointer;
  transition: background 0.2s;
}

.editable-field:hover {
  background: rgba(14, 99, 156, 0.1);
}

.inline-edit-btn {
  background: transparent;
  border: none;
  color: var(--muted);
  cursor: pointer;
  padding: 4px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  margin-left: 8px;
  opacity: 0;
  transition: all 0.2s;
}

.viz-section:hover .inline-edit-btn {
  opacity: 1;
}

.inline-edit-btn:hover {
  background: var(--sunken);
  color: var(--muted);
}

.inline-edit {
  margin-top: 8px;
}

.inline-edit-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.save-btn.small,
.cancel-btn.small {
  padding: 4px 12px;
  font-size: 12px;
}

.tag-remove {
  background: transparent;
  border: none;
  color: var(--danger);
  cursor: pointer;
  padding: 0 4px;
  margin-left: 4px;
  font-size: 16px;
  line-height: 1;
  border-radius: var(--radius-sm);
}

.tag-remove:hover {
  background: var(--danger);
}

.tag-add {
  background: var(--surface);
  border: 1px dashed var(--border-strong);
  color: var(--muted);
  cursor: pointer;
  padding: 4px 12px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  margin-top: 4px;
}

.tag-add:hover {
  background: var(--sunken);
}

.tag-edit {
  background: transparent;
  border: none;
  color: var(--ink);
  cursor: pointer;
  padding: 0 4px;
  margin-left: 4px;
  font-size: 14px;
  line-height: 1;
  border-radius: var(--radius-sm);
  display: inline-flex;
  align-items: center;
  opacity: 0;
  transition: all 0.2s;
}

.tag:hover .tag-edit {
  opacity: 1;
}

.tag-edit:hover {
  background: var(--ink);
  color: var(--ink-text);
}

.tag-input {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 2px 6px;
  color: var(--muted);
  font-size: 12px;
  min-width: 100px;
  flex: 1;
}

.task-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}

.task-edit {
  background: transparent;
  border: none;
  color: var(--ink);
  cursor: pointer;
  padding: 2px 4px;
  border-radius: var(--radius-sm);
  display: inline-flex;
  align-items: center;
  opacity: 0;
  transition: all 0.2s;
}

.task-item:hover .task-edit {
  opacity: 1;
}

.task-edit:hover {
  background: var(--ink);
  color: var(--ink-text);
}

.task-remove,
.step-remove {
  background: transparent;
  border: none;
  color: var(--danger);
  cursor: pointer;
  padding: 2px 4px;
  border-radius: var(--radius-sm);
  display: inline-flex;
  align-items: center;
  opacity: 0;
  transition: all 0.2s;
}

.task-item:hover .task-remove,
.step-item:hover .step-remove {
  opacity: 1;
}

.task-remove:hover,
.step-remove:hover {
  background: var(--danger-soft);
  color: var(--danger);
}

.task-add,
.step-add {
  background: var(--ink);
  border: none;
  color: var(--ink-text);
  cursor: pointer;
  padding: 4px 12px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  margin-top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.task-add:hover,
.step-add:hover {
  background: var(--sunken);
}

.step-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}

.step-edit {
  background: transparent;
  border: none;
  color: var(--ink);
  cursor: pointer;
  padding: 2px 4px;
  border-radius: var(--radius-sm);
  display: inline-flex;
  align-items: center;
  opacity: 0;
  transition: all 0.2s;
}

.step-item:hover .step-edit {
  opacity: 1;
}

.step-edit:hover {
  background: var(--ink);
  color: var(--ink-text);
}

.step-input {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 4px 8px;
  color: var(--muted);
  font-size: 13px;
  flex: 1;
  min-width: 200px;
}

.empty-list {
  color: var(--muted);
  font-style: italic;
  padding: 8px 0;
}

.column-row {
  transition: background 0.2s;
}

.column-row:hover {
  background: var(--sunken);
}

.text-success {
  color: var(--success);
}

.text-error {
  color: var(--danger);
}

.text-muted {
  color: var(--muted);
}

.badge {
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  font-size: 11px;
  font-weight: 600;
}

.badge.primary {
  background: var(--ink);
  color: var(--ink-text);
}

.badge.foreign {
  background: var(--ink);
  color: var(--ink-text);
}

.plain-list, .flow-list { margin: 0; padding-left: 20px; display: grid; gap: 6px; font-size: 13px; color: var(--text); }
.flow-result { color: var(--muted); }
.viz-hint { font-size: 12px; color: var(--muted); margin-top: 6px; }
</style>
