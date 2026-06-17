import os
import time
import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Cache configuration (10 minutes)
CACHE_DURATION = 600
feed_cache = {
    "data": None,
    "timestamp": 0
}

def fetch_and_parse_feed():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    req = urllib.request.Request(
        url,
        headers={
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        xml_data = response.read()
    
    root = ET.fromstring(xml_data)
    ns = {'ns': 'http://www.w3.org/2005/Atom'}
    
    entries = []
    for entry in root.findall('ns:entry', ns):
        title_node = entry.find('ns:title', ns)
        title = title_node.text if title_node is not None else ""
        
        id_node = entry.find('ns:id', ns)
        id_val = id_node.text if id_node is not None else ""
        
        updated_node = entry.find('ns:updated', ns)
        updated = updated_node.text if updated_node is not None else ""
        
        link_node = entry.find("ns:link[@rel='alternate']", ns)
        link = link_node.attrib.get('href') if link_node is not None else ""
        if not link:
            link_node = entry.find("ns:link", ns)
            link = link_node.attrib.get('href') if link_node is not None else ""
            
        content_node = entry.find('ns:content', ns)
        content = content_node.text if content_node is not None else ""
        
        entries.append({
            'id': id_val,
            'title': title,
            'updated': updated,
            'link': link,
            'content': content
        })
    return entries

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    bypass_cache = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    if bypass_cache or not feed_cache['data'] or (current_time - feed_cache['timestamp'] > CACHE_DURATION):
        try:
            feed_cache['data'] = fetch_and_parse_feed()
            feed_cache['timestamp'] = current_time
            return jsonify({
                'data': feed_cache['data'],
                'cached': False,
                'timestamp': feed_cache['timestamp']
            })
        except Exception as e:
            # Fallback to cache if request fails but we have old data
            if feed_cache['data']:
                return jsonify({
                    'data': feed_cache['data'],
                    'cached': True,
                    'timestamp': feed_cache['timestamp'],
                    'error': str(e)
                })
            return jsonify({'error': f"Failed to fetch release notes: {str(e)}"}), 500
            
    return jsonify({
        'data': feed_cache['data'],
        'cached': True,
        'timestamp': feed_cache['timestamp']
    })

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=8080)

