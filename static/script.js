document.addEventListener('DOMContentLoaded', () => {
    // Application State
    let releaseNotes = []; // Raw response data
    let allItems = [];     // Parsed individual release note items
    let selectedItems = []; // User selected items for Tweeting
    
    // DOM Elements
    const btnRefresh = document.getElementById('btnRefresh');
    const syncStatus = document.getElementById('syncStatus');
    const statusIndicator = syncStatus.querySelector('.status-indicator');
    const statusText = syncStatus.querySelector('.status-text');
    
    const txtSearch = document.getElementById('txtSearch');
    const filterButtons = document.querySelectorAll('.filter-btn');
    
    const feedContent = document.getElementById('feedContent');
    const loadingState = document.getElementById('loadingState');
    const errorState = document.getElementById('errorState');
    const errorMessage = document.getElementById('errorMessage');
    const btnRetry = document.getElementById('btnRetry');
    const emptyState = document.getElementById('emptyState');
    
    const selectionCount = document.getElementById('selectionCount');
    const btnClearSelection = document.getElementById('btnClearSelection');
    const selectedItemsPreview = document.getElementById('selectedItemsPreview');
    const tweetText = document.getElementById('tweetText');
    const charUsed = document.getElementById('charUsed');
    const charCounter = document.getElementById('charCounter');
    const btnShorten = document.getElementById('btnShorten');
    const btnCopyTweet = document.getElementById('btnCopyTweet');
    const btnTweet = document.getElementById('btnTweet');
    
    // Active filters state
    let activeTypeFilter = 'all';
    let activeSearchQuery = '';

    // Initialize Lucide Icons
    lucide.createIcons();

    // Fetch and Load Release Notes
    async function loadReleaseNotes(forceRefresh = false) {
        setLoadingState(true);
        updateSyncStatus('syncing', 'Fetching updates...');
        
        try {
            const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const result = await response.json();
            releaseNotes = result.data || [];
            
            // Parse all XML entry contents to structured items
            parseFeedEntries();
            
            // Render the items
            renderFeed();
            
            // Update Sync Status
            const dateStr = result.timestamp ? new Date(result.timestamp * 1000).toLocaleTimeString() : new Date().toLocaleTimeString();
            updateSyncStatus('success', `Updated at ${dateStr}`);
            setLoadingState(false);
        } catch (error) {
            console.error('Error fetching release notes:', error);
            showError(error.message || 'An error occurred while connecting to the server.');
            updateSyncStatus('error', 'Sync failed');
            setLoadingState(false);
        }
    }

    // Parse feed entries XML content using DOMParser
    function parseFeedEntries() {
        allItems = [];
        const parser = new DOMParser();
        
        releaseNotes.forEach(entry => {
            if (!entry.content) return;
            
            const doc = parser.parseFromString(entry.content, 'text/html');
            let currentType = 'Feature';
            let currentParagraphs = [];
            let itemIndex = 0;
            
            // Gather all nodes inside body to extract H3 and P content
            const nodes = Array.from(doc.body.childNodes);
            
            const addCurrentAccumulated = () => {
                if (currentParagraphs.length > 0) {
                    const htmlContent = currentParagraphs.map(p => p.outerHTML || p.textContent).join('');
                    
                    // Simple clean up of text content for Tweet building
                    let textContent = currentParagraphs
                        .map(p => p.textContent.trim())
                        .filter(txt => txt.length > 0)
                        .join(' ');
                        
                    allItems.push({
                        id: `${entry.id}-${itemIndex++}`,
                        date: entry.title,
                        type: normalizeType(currentType),
                        originalType: currentType, // E.g., "Feature", "Issue"
                        html: htmlContent,
                        text: textContent,
                        link: entry.link
                    });
                    currentParagraphs = [];
                }
            };
            
            nodes.forEach(node => {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    const tagName = node.tagName.toLowerCase();
                    if (tagName === 'h3') {
                        addCurrentAccumulated();
                        currentType = node.textContent.trim();
                    } else {
                        currentParagraphs.push(node);
                    }
                } else if (node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0) {
                    // Just wrap plain text nodes in custom div/span if any, or push as is
                    const span = document.createElement('span');
                    span.textContent = node.textContent;
                    currentParagraphs.push(span);
                }
            });
            
            // Add the final accumulated item
            addCurrentAccumulated();
            
            // Fallback for feeds without structured h3/p pairs
            if (itemIndex === 0 && doc.body.textContent.trim().length > 0) {
                allItems.push({
                    id: `${entry.id}-0`,
                    date: entry.title,
                    type: 'change',
                    originalType: 'Update',
                    html: doc.body.innerHTML,
                    text: doc.body.textContent.trim(),
                    link: entry.link
                });
            }
        });
    }

    // Normalise BigQuery tag labels
    function normalizeType(type) {
        const t = type.toLowerCase();
        if (t.includes('feature')) return 'feature';
        if (t.includes('issue') || t.includes('bug') || t.includes('fix')) return 'issue';
        if (t.includes('change') || t.includes('improve')) return 'change';
        if (t.includes('deprecation') || t.includes('deprecated')) return 'deprecation';
        return 'change';
    }

    // Get color badge type class
    function getBadgeClass(type) {
        switch (type) {
            case 'feature': return 'badge-feature';
            case 'change': return 'badge-change';
            case 'issue': return 'badge-issue';
            case 'deprecation': return 'badge-deprecation';
            default: return 'badge-change';
        }
    }

    // Get Emoji representation for updates
    function getItemEmoji(type) {
        switch (type) {
            case 'feature': return '✨';
            case 'change': return '⚙️';
            case 'issue': return '🐞';
            case 'deprecation': return '⚠️';
            default: return '📢';
        }
    }

    // Render the Feed based on filters & search queries
    function renderFeed() {
        feedContent.innerHTML = '';
        
        // Filter items
        const filteredItems = allItems.filter(item => {
            const matchesType = activeTypeFilter === 'all' || item.type === activeTypeFilter;
            const matchesSearch = activeSearchQuery === '' || 
                item.text.toLowerCase().includes(activeSearchQuery) || 
                item.date.toLowerCase().includes(activeSearchQuery) ||
                item.originalType.toLowerCase().includes(activeSearchQuery);
            return matchesType && matchesSearch;
        });

        if (filteredItems.length === 0) {
            emptyState.classList.remove('hidden');
            return;
        }
        emptyState.classList.add('hidden');

        // Group filtered items by date
        const dateGroups = {};
        filteredItems.forEach(item => {
            if (!dateGroups[item.date]) {
                dateGroups[item.date] = {
                    date: item.date,
                    link: item.link,
                    items: []
                };
            }
            dateGroups[item.date].items.push(item);
        });

        // Sort dates: feed is typically chronological, but let's output cards in feed order
        Object.values(dateGroups).forEach(group => {
            const card = document.createElement('article');
            card.className = 'release-card';
            
            // Header
            const header = document.createElement('div');
            header.className = 'release-card-header';
            header.innerHTML = `
                <h2>${group.date}</h2>
                <a href="${group.link || 'https://docs.cloud.google.com/bigquery/docs/release-notes'}" 
                   target="_blank" rel="noopener noreferrer" class="release-card-link" title="Open official notes">
                    <i data-lucide="external-link"></i>
                </a>
            `;
            card.appendChild(header);

            // Items Container
            const itemsContainer = document.createElement('div');
            itemsContainer.className = 'release-items';

            group.items.forEach(item => {
                const isSelected = selectedItems.some(sel => sel.id === item.id);
                
                const itemEl = document.createElement('div');
                itemEl.className = `release-item ${isSelected ? 'selected' : ''}`;
                itemEl.dataset.id = item.id;
                
                itemEl.innerHTML = `
                    <div class="item-select-checkbox">
                        <i data-lucide="check"></i>
                    </div>
                    <div class="item-body">
                        <div class="item-meta">
                            <span class="type-badge ${getBadgeClass(item.type)}">${item.originalType}</span>
                        </div>
                        <div class="item-desc">
                            ${item.html}
                        </div>
                        <div class="item-actions">
                            <button class="btn btn-small btn-secondary btn-action-tweet" title="Tweet about this specific update">
                                <i data-lucide="twitter" style="color: var(--color-twitter); width: 14px; height: 14px;"></i> Tweet This
                            </button>
                        </div>
                    </div>
                `;

                // Add Click to Select handler
                itemEl.addEventListener('click', (e) => {
                    // If they clicked the Tweet This button, handle it separately
                    if (e.target.closest('.btn-action-tweet')) {
                        e.stopPropagation();
                        tweetIndividualItem(item);
                        return;
                    }
                    
                    // Stop hyperlink clicks from triggering selection toggle
                    if (e.target.tagName.toLowerCase() === 'a') {
                        e.stopPropagation();
                        return;
                    }

                    toggleItemSelection(item, itemEl);
                });

                itemsContainer.appendChild(itemEl);
            });

            card.appendChild(itemsContainer);
            feedContent.appendChild(card);
        });

        // Refresh icons within dynamic content
        lucide.createIcons();
    }

    // Toggle item selection
    function toggleItemSelection(item, element) {
        const idx = selectedItems.findIndex(sel => sel.id === item.id);
        if (idx > -1) {
            selectedItems.splice(idx, 1);
            element.classList.remove('selected');
        } else {
            selectedItems.push(item);
            element.classList.add('selected');
        }
        
        updateComposer();
    }

    // Add / Remove item by ID (e.g., from tags)
    function removeItemSelectionById(id) {
        selectedItems = selectedItems.filter(item => item.id !== id);
        
        // Remove selected class in UI list if it's currently rendered
        const elements = feedContent.querySelectorAll(`.release-item[data-id="${id}"]`);
        elements.forEach(el => el.classList.remove('selected'));
        
        updateComposer();
    }

    // Update Tweet Composer UI state
    function updateComposer() {
        const count = selectedItems.length;
        selectionCount.textContent = `${count} selected`;
        
        // Clear all button visibility
        if (count > 0) {
            btnClearSelection.classList.remove('hidden');
        } else {
            btnClearSelection.classList.add('hidden');
        }

        // Render selected tags preview
        selectedItemsPreview.innerHTML = '';
        if (count === 0) {
            selectedItemsPreview.innerHTML = `
                <div class="empty-composer-msg">
                    <i data-lucide="plus-circle"></i>
                    <p>Click updates in the feed to build your tweet draft.</p>
                </div>
            `;
            tweetText.value = '';
            btnTweet.disabled = true;
            btnShorten.disabled = true;
            updateCharCount();
            lucide.createIcons();
            return;
        }

        selectedItems.forEach(item => {
            const tag = document.createElement('div');
            tag.className = 'selected-item-tag';
            
            // Clean text preview
            const textPreview = item.text.substring(0, 45) + (item.text.length > 45 ? '...' : '');
            
            tag.innerHTML = `
                <span><strong>[${item.originalType}]</strong> ${textPreview}</span>
                <button class="btn-remove-tag" data-id="${item.id}" title="Remove update">
                    <i data-lucide="x"></i>
                </button>
            `;

            // Tag removal click handler
            tag.querySelector('.btn-remove-tag').addEventListener('click', (e) => {
                e.stopPropagation();
                removeItemSelectionById(item.id);
            });

            selectedItemsPreview.appendChild(tag);
        });

        // Recreate icons
        lucide.createIcons();

        // Regenerate default draft content
        generateDraftText();
        btnShorten.disabled = false;
    }

    // Generate draft text from selected items
    function generateDraftText() {
        if (selectedItems.length === 0) {
            tweetText.value = '';
            updateCharCount();
            return;
        }

        // Group selected items by date
        const dateGroups = {};
        selectedItems.forEach(item => {
            if (!dateGroups[item.date]) {
                dateGroups[item.date] = [];
            }
            dateGroups[item.date].push(item);
        });

        let draft = "BigQuery Updates 🚀\n\n";
        
        Object.keys(dateGroups).forEach(date => {
            draft += `📅 ${date}:\n`;
            dateGroups[date].forEach(item => {
                const emoji = getItemEmoji(item.type);
                // Truncate individual descriptions moderately to keep them fitting
                let desc = item.text.replace(/\s+/g, ' ').trim();
                if (desc.length > 120) {
                    desc = desc.substring(0, 117) + '...';
                }
                draft += `${emoji} ${desc}\n`;
            });
            draft += '\n';
        });

        const uniqueLinks = [...new Set(selectedItems.map(item => item.link))];
        if (uniqueLinks.length === 1 && uniqueLinks[0]) {
            draft += `Ref: ${uniqueLinks[0]}\n`;
        } else {
            draft += `Ref: https://docs.cloud.google.com/bigquery/docs/release-notes\n`;
        }
        
        draft += "#BigQuery #GCP";
        
        tweetText.value = draft;
        updateCharCount();
    }

    // Update Tweet Character count and styling
    function updateCharCount() {
        const len = tweetText.value.length;
        charUsed.textContent = len;
        
        // Color classes
        charCounter.className = 'char-counter';
        if (len > 280) {
            charCounter.classList.add('danger');
            btnTweet.disabled = true;
        } else if (len > 255) {
            charCounter.classList.add('warning');
            btnTweet.disabled = false;
        } else {
            btnTweet.disabled = len === 0;
        }
    }

    // Individual quick-tweet action button handler
    function tweetIndividualItem(item) {
        const emoji = getItemEmoji(item.type);
        let desc = item.text.replace(/\s+/g, ' ').trim();
        
        // Max Tweet length is 280. Formatted layout is:
        // "BigQuery [Feature] on [Date]: [Desc] Ref: [Link] #BigQuery"
        // Let's reserve space for tags, template format, and link (approx 120 chars)
        const formatOverhead = `BigQuery ${emoji} [${item.originalType}] (${item.date}): \n\nRef: ${item.link || 'https://docs.cloud.google.com/bigquery/docs/release-notes'} #BigQuery`.length;
        const availableDescLength = 280 - formatOverhead - 5;
        
        if (desc.length > availableDescLength) {
            desc = desc.substring(0, availableDescLength) + '...';
        }
        
        const text = `BigQuery ${emoji} [${item.originalType}] (${item.date}):\n${desc}\n\nRef: ${item.link || 'https://docs.cloud.google.com/bigquery/docs/release-notes'} #BigQuery`;
        
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank', 'width=550,height=420');
    }

    // Smart Shorten draft function
    function performSmartShorten() {
        if (selectedItems.length === 0) return;
        
        const dateGroups = {};
        selectedItems.forEach(item => {
            if (!dateGroups[item.date]) {
                dateGroups[item.date] = [];
            }
            dateGroups[item.date].push(item);
        });

        // Shortening logic tries reducing text lengths in stages
        const generateShort = (descLenLimit, includeHashtags) => {
            let draft = "BigQuery Updates 🚀\n";
            
            Object.keys(dateGroups).forEach(date => {
                draft += `📅 ${date}:\n`;
                dateGroups[date].forEach(item => {
                    const emoji = getItemEmoji(item.type);
                    let desc = item.text.replace(/\s+/g, ' ').trim();
                    if (desc.length > descLenLimit) {
                        desc = desc.substring(0, descLenLimit - 3) + '...';
                    }
                    draft += `${emoji} ${desc}\n`;
                });
            });
            
            draft += `\nRef: https://goo.gle/bq-releases\n`; // Compressed URL
            if (includeHashtags) {
                draft += "#BigQuery #GCP";
            }
            return draft;
        };

        // Attempt compressions
        let shortened = generateShort(80, true);
        if (shortened.length > 280) {
            shortened = generateShort(55, true);
        }
        if (shortened.length > 280) {
            shortened = generateShort(40, false);
        }
        if (shortened.length > 280) {
            shortened = generateShort(25, false);
        }

        tweetText.value = shortened;
        updateCharCount();
    }

    // Sync status manager
    function updateSyncStatus(status, text) {
        statusIndicator.className = 'status-indicator';
        statusIndicator.classList.add(status);
        statusText.textContent = text;
    }

    // Set page state during fetch/load operations
    function setLoadingState(isLoading) {
        if (isLoading) {
            loadingState.classList.remove('hidden');
            feedContent.classList.add('hidden');
            errorState.classList.add('hidden');
            emptyState.classList.add('hidden');
            btnRefresh.querySelector('.icon-spin-target').classList.add('spin');
            btnRefresh.disabled = true;
        } else {
            loadingState.classList.add('hidden');
            feedContent.classList.remove('hidden');
            btnRefresh.querySelector('.icon-spin-target').classList.remove('spin');
            btnRefresh.disabled = false;
        }
    }

    // Show Error State
    function showError(msg) {
        errorMessage.textContent = msg;
        errorState.classList.remove('hidden');
        feedContent.classList.add('hidden');
        loadingState.classList.add('hidden');
        emptyState.classList.add('hidden');
    }

    // Event Listeners
    btnRefresh.addEventListener('click', () => {
        loadReleaseNotes(true);
    });

    btnRetry.addEventListener('click', () => {
        loadReleaseNotes(true);
    });

    // Search and Input Filter handlers
    txtSearch.addEventListener('input', (e) => {
        activeSearchQuery = e.target.value.toLowerCase().trim();
        renderFeed();
    });

    filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            filterButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeTypeFilter = btn.dataset.type;
            renderFeed();
        });
    });

    // Tweet text manually typed handler
    tweetText.addEventListener('input', updateCharCount);

    // Clear composer selections
    btnClearSelection.addEventListener('click', () => {
        selectedItems = [];
        const items = feedContent.querySelectorAll('.release-item.selected');
        items.forEach(el => el.classList.remove('selected'));
        updateComposer();
    });

    // Shorten button handler
    btnShorten.addEventListener('click', performSmartShorten);

    // Copy Tweet to clipboard handler
    btnCopyTweet.addEventListener('click', () => {
        const text = tweetText.value;
        if (!text) return;
        
        navigator.clipboard.writeText(text).then(() => {
            const originalHTML = btnCopyTweet.innerHTML;
            btnCopyTweet.innerHTML = `<i data-lucide="check" style="color: var(--color-feature)"></i> Copied!`;
            lucide.createIcons();
            
            setTimeout(() => {
                btnCopyTweet.innerHTML = originalHTML;
                lucide.createIcons();
            }, 2000);
        }).catch(err => {
            console.error('Failed to copy text: ', err);
            alert('Failed to copy text to clipboard.');
        });
    });

    // Tweet Draft Intent action
    btnTweet.addEventListener('click', () => {
        const text = tweetText.value;
        if (!text) return;
        
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank', 'width=550,height=420');
    });

    // Initial load on startup
    loadReleaseNotes(false);
});
