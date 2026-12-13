/******************************************
 Alluvial diagram: Daily usage -> (middle variable) -> GPA
 Data: Social_media_impact_on_life.csv (Kaggle)

 Structure:
   1. Axis configuration  - which variables are columns and how students are binned
   2. Data preprocessing  - converts CSV strings to numbers
   3. Filters             - onFilterChanged() reads the dropdowns and redraws (like Lab 4)
   4. computeLayout       - groups students into ribbons and computes positions
   5. drawAlluvial        - draws ribbons, boxes, and labels (enter -> update -> exit)
******************************************/

// ---------- 1. Axis configuration ----------
// Each axis is one column of the diagram. Categories are listed top to bottom,
// "better" outcomes on top. bin(d) returns the category index a student falls
// into, or null if the student has no value for that variable.

var USAGE_AXIS = {
    title: 'Daily usage',
    categories: ['Low (<4 h)', 'Medium (4–7 h)', 'High (7+ h)'],
    bin: function (d) {
        if (d.usageHours < 4) return 0;
        if (d.usageHours < 7) return 1;
        return 2;
    }
};

var GPA_AXIS = {
    title: 'GPA',
    categories: ['3.5+', '3.0–3.5', 'Under 3.0'],
    bin: function (d) {
        if (d.gpa === null) return null;
        if (d.gpa >= 3.5) return 0;
        if (d.gpa >= 3.0) return 1;
        return 2;
    }
};

// Choices for the middle column (picked with the "Middle column" dropdown)
var MIDDLE_AXES = {
    sleepQuality: {
        title: 'Sleep quality',
        categories: ['Good (4–5)', 'Fair (3)', 'Poor (1–2)'],
        bin: function (d) {
            if (d.sleepQuality >= 4) return 0;
            if (d.sleepQuality === 3) return 1;
            return 2;
        }
    },
    sleepHours: {
        title: 'Sleep per night',
        categories: ['7+ h', '6–7 h', 'Under 6 h'],
        bin: function (d) {
            if (d.sleepHours >= 7) return 0;
            if (d.sleepHours >= 6) return 1;
            return 2;
        }
    },
    stress: {
        // Standard Perceived Stress Scale ranges (score 0–40)
        title: 'Perceived stress',
        categories: ['Low (0–13)', 'Moderate (14–26)', 'High (27–40)'],
        bin: function (d) {
            if (d.stress === null) return null;
            if (d.stress <= 13) return 0;
            if (d.stress <= 26) return 1;
            return 2;
        }
    },
    mentalHealth: {
        title: 'Mental health index',
        categories: ['Higher (80+)', 'Middle (65–79)', 'Lower (<65)'],
        bin: function (d) {
            if (d.mentalHealth >= 80) return 0;
            if (d.mentalHealth >= 65) return 1;
            return 2;
        }
    }
};

// The current columns, left to right. The middle one changes with the dropdown.
var AXES = [USAGE_AXIS, MIDDLE_AXES.sleepQuality, GPA_AXIS];

// Ribbon color comes from the first axis (usage level): low, medium, high
var usageColors = ['#B4C6D0', '#304F6E', '#82A256'];
var usageNames = ['Low usage', 'Medium usage', 'High usage'];

// ---------- Layout parameters ----------
var svg = d3.select('#alluvial');
var svgWidth = +svg.attr('width');
var svgHeight = +svg.attr('height');

var padding = { t: 40, r: 150, b: 10, l: 150 };
var chartWidth = svgWidth - padding.l - padding.r;
var chartHeight = svgHeight - padding.t - padding.b;

var nodeWidth = 24;     // width of the dark category boxes
var nodePadding = 14;   // vertical gap between boxes on the same axis
var duration = 750;     // length of transitions in ms

// x position (left edge of the box) for each axis: axis 0 at the left edge,
// the last axis at the right edge
var xScale = d3.scaleLinear()
    .domain([0, AXES.length - 1])
    .range([0, chartWidth - nodeWidth]);

// Size of the white box behind the middle-column labels
var labelBoxWidth = 118;
var labelBoxHeight = 34;

var chartG = svg.append('g')
    .attr('transform', 'translate(' + [padding.l, padding.t] + ')');

// Layers so ribbons are always drawn behind boxes and labels
var ribbonLayer = chartG.append('g').attr('class', 'ribbons');
var nodeLayer = chartG.append('g').attr('class', 'nodes');

// Message shown when the filters leave no students
var emptyMessage = chartG.append('text')
    .attr('class', 'empty-message')
    .attr('x', chartWidth / 2)
    .attr('y', chartHeight / 2)
    .attr('display', 'none')
    .text('No students match these filters');

// Tooltip div that is hidden until a ribbon is hovered (like Lab 3)
var tooltip = d3.select('body').append('div')
    .attr('class', 'tooltip');


// ---------- 2. Data preprocessing ----------
// Converts each CSV row; blank values become null so those students can be skipped.
function dataPreprocessor(row) {
    return {
        id: row.Student_ID,
        usageHours: +row.Daily_Usage_Hours,
        sleepQuality: +row.Sleep_Quality_Score,
        sleepHours: +row.Sleep_Duration_Hours,
        stress: row.Perceived_Stress_Score === '' ? null : +row.Perceived_Stress_Score,
        mentalHealth: +row.Mental_Health_Index,
        gpa: row.Academic_Performance_GPA === '' ? null : +row.Academic_Performance_GPA,
        platform: row.Primary_Platform,
        lateNight: row.Late_Night_Usage === 'True',
        academicLevel: row.Academic_Level
    };
}


// ---------- 3. Filters ----------
var allStudents;

// Called by every dropdown (onchange in index.html)
function onFilterChanged() {
    var middle = d3.select('#middleSelect').property('value');
    var platform = d3.select('#platformSelect').property('value');
    var lateNight = d3.select('#lateNightSelect').property('value');
    var level = d3.select('#levelSelect').property('value');

    // Swap the middle column
    AXES[1] = MIDDLE_AXES[middle];

    // Keep only students that match every filter
    var filtered = allStudents.filter(function (d) {
        if (platform !== 'all' && d.platform !== platform) return false;
        if (lateNight === 'yes' && !d.lateNight) return false;
        if (lateNight === 'no' && d.lateNight) return false;
        if (level !== 'all' && d.academicLevel !== level) return false;
        return true;
    });

    drawAlluvial(computeLayout(filtered));
}

// Called by the Reset button: put every dropdown back to its first option
function resetFilters() {
    d3.selectAll('#controls select').property('selectedIndex', 0);
    onFilterChanged();
}


// ---------- 4. Layout ----------
// Groups students by their category on every axis. Each unique combination
// (e.g. High usage -> Poor sleep -> Under 3.0) becomes one ribbon.
function computeLayout(students) {
    // Count students per combination of categories, keyed like "2-2-1".
    // Students missing a value on any axis (e.g. no stress score) are skipped.
    var counts = {};
    var total = 0;
    for (var s = 0; s < students.length; s++) {
        var cats = AXES.map(function (axis) { return axis.bin(students[s]); });
        if (cats.indexOf(null) !== -1) continue;

        var key = cats.join('-');
        if (counts[key] === undefined) counts[key] = 0;
        counts[key] += 1;
        total += 1;
    }

    // Turn the counts into an array of ribbon objects
    var ribbons = [];
    for (var ribbonKey in counts) {
        ribbons.push({
            key: ribbonKey,
            cats: ribbonKey.split('-').map(Number), // category index on each axis
            count: counts[ribbonKey],
            percent: counts[ribbonKey] / total, // share of the students shown
            y0: [],  // top edge of the ribbon at each axis (filled in below)
            y1: []   // bottom edge of the ribbon at each axis
        });
    }

    // Pixels per student. The axis with the most categories decides how much
    // space is lost to padding, so every column has the same total height.
    var maxCategories = d3.max(AXES, function (a) { return a.categories.length; });
    var k = total > 0 ? (chartHeight - nodePadding * (maxCategories - 1)) / total : 0;

    var nodes = [];

    AXES.forEach(function (axis, i) {
        var y = 0;

        axis.categories.forEach(function (label, j) {
            // Ribbons passing through this box
            var inNode = ribbons.filter(function (r) { return r.cats[i] === j; });

            // Order ribbons inside the box: by usage first so colors stay
            // together, then by the other axes to reduce crossings.
            var sortAxes = d3.range(AXES.length).filter(function (a) { return a !== i; });
            inNode.sort(function (a, b) {
                for (var t = 0; t < sortAxes.length; t++) {
                    var diff = a.cats[sortAxes[t]] - b.cats[sortAxes[t]];
                    if (diff !== 0) return diff;
                }
                return 0;
            });

            // Number of students in this box
            var count = 0;
            for (var c = 0; c < inNode.length; c++) {
                count += inNode[c].count;
            }
            var node = {
                key: i + '-' + j,
                axis: i,
                label: label,
                count: count,
                percent: total > 0 ? count / total : 0,
                x: xScale(i),
                y0: y,
                y1: y + count * k
            };
            nodes.push(node);

            // Stack the ribbon slices inside this box
            var sliceY = node.y0;
            inNode.forEach(function (r) {
                r.y0[i] = sliceY;
                r.y1[i] = sliceY + r.count * k;
                sliceY = r.y1[i];
            });

            // Skip the gap for empty categories so boxes don't float apart
            if (count > 0) y = node.y1 + nodePadding;
        });
    });

    return { total: total, nodes: nodes, ribbons: ribbons };
}

// Builds the SVG path "d" string for one ribbon, using the path commands
// from Lab 1: M = move to, C = cubic curve, L = line to, Z = close.
// The ribbon runs along its top edge from the first axis to the last,
// then back along its bottom edge, with an S-curve between each pair of axes.
function ribbonPath(r) {
    var n = AXES.length;

    // Top edge, left to right
    var d = 'M' + (xScale(0) + nodeWidth) + ',' + r.y0[0];
    for (var i = 0; i < n - 1; i++) {
        var xa = xScale(i) + nodeWidth;   // right edge of this box
        var xb = xScale(i + 1);           // left edge of the next box
        var xm = (xa + xb) / 2;           // control points halfway between
        d += ' C' + xm + ',' + r.y0[i] + ' ' + xm + ',' + r.y0[i + 1] + ' ' + xb + ',' + r.y0[i + 1];
        // Pass straight through a middle box
        if (i + 1 < n - 1) d += ' L' + (xb + nodeWidth) + ',' + r.y0[i + 1];
    }

    // Down the right end, then the bottom edge, right to left
    d += ' L' + xScale(n - 1) + ',' + r.y1[n - 1];
    for (var j = n - 1; j > 0; j--) {
        var xr = xScale(j);                 // left edge of this box
        var xl = xScale(j - 1) + nodeWidth; // right edge of the previous box
        var xm2 = (xl + xr) / 2;
        if (j < n - 1) d += ' L' + xr + ',' + r.y1[j];
        d += ' C' + xm2 + ',' + r.y1[j] + ' ' + xm2 + ',' + r.y1[j - 1] + ' ' + xl + ',' + r.y1[j - 1];
    }

    return d + ' Z';
}


// ---------- 5. Drawing ----------
// Label text for a box, e.g. "1,565 (35%)"
function countText(d) {
    return d.count.toLocaleString() + ' (' + percentText(d.percent) + ')';
}

// Whole percent, but very small groups say "<1%" instead of "0%"
function percentText(p) {
    return p > 0 && p < 0.01 ? '<1%' : Math.round(p * 100) + '%';
}

// Details on demand: highlight the hovered ribbon, fade the others (style.css),
// and list the ribbon's category on each axis in the tooltip
function onRibbonOver(d) {
    ribbonLayer.classed('hovering', true);
    d3.select(this).classed('hovered', true);

    tooltip.html('');
    tooltip.append('div')
        .attr('class', 'tooltip-count')
        .text(d.count.toLocaleString() + (d.count === 1 ? ' student' : ' students') +
            ' (' + percentText(d.percent) + ' of those shown)');
    AXES.forEach(function (axis, i) {
        tooltip.append('div').text(axis.title + ': ' + axis.categories[d.cats[i]]);
    });

    onRibbonMove();
    tooltip.style('opacity', 1);
}

// Keep the tooltip next to the mouse
function onRibbonMove() {
    tooltip
        .style('left', (d3.event.pageX + 12) + 'px')
        .style('top', (d3.event.pageY + 12) + 'px');
}

function onRibbonOut() {
    ribbonLayer.classed('hovering', false);
    d3.select(this).classed('hovered', false);
    tooltip.style('opacity', 0);
}

function drawAlluvial(layout) {
    emptyMessage.attr('display', layout.total === 0 ? null : 'none');

    // --- Axis titles (the middle one changes with the dropdown) ---
    var titles = chartG.selectAll('.axis-title')
        .data(AXES);

    titles.enter()
        .append('text')
        .attr('class', 'axis-title')
        .attr('y', -16)
        .merge(titles)
        .attr('x', function (d, i) { return xScale(i) + nodeWidth / 2; })
        .text(function (d) { return d.title; });

    titles.exit().remove();

    // --- Ribbons: enter -> update -> exit, keyed by category combination ---
    var ribbons = ribbonLayer.selectAll('.ribbon')
        .data(layout.ribbons, function (d) { return d.key; });

    // New ribbons start invisible in their final shape, then fade in
    var ribbonsEnter = ribbons.enter()
        .append('path')
        .attr('class', 'ribbon')
        .attr('d', ribbonPath)
        .attr('fill', function (d) { return usageColors[d.cats[0]]; })
        .style('opacity', 0)
        .on('mouseover', onRibbonOver)
        .on('mousemove', onRibbonMove)
        .on('mouseout', onRibbonOut);

    // Existing ribbons move smoothly to their new shape
    ribbonsEnter.merge(ribbons)
        .transition()
        .duration(duration)
        .attr('d', ribbonPath)
        .style('opacity', 1);

    // Ribbons with no students left fade out
    ribbons.exit()
        .style('pointer-events', 'none')
        .transition()
        .duration(duration)
        .style('opacity', 0)
        .remove();

    // --- Category boxes: one group per box with a rect and a label ---
    var nodes = nodeLayer.selectAll('.node')
        .data(layout.nodes, function (d) { return d.key; });

    var nodesEnter = nodes.enter()
        .append('g')
        .attr('class', 'node');

    nodesEnter.append('rect')
        .attr('class', 'node-box')
        .attr('x', function (d) { return d.x; })
        .attr('width', nodeWidth);

    // Label group: a white background rect and two lines of text.
    // The group is placed at the middle of the box; everything inside is
    // positioned relative to that point.
    var labelEnter = nodesEnter.append('g').attr('class', 'label');
    labelEnter.append('rect')
        .attr('class', 'label-bg')
        .attr('x', -4)
        .attr('y', -14)
        .attr('width', labelBoxWidth)
        .attr('height', labelBoxHeight);
    labelEnter.append('text')
        .attr('class', 'node-label name')
        .attr('y', 0);
    labelEnter.append('text')
        .attr('class', 'node-label count')
        .attr('y', 14);

    nodes.exit().remove();

    var nodeGroups = nodesEnter.merge(nodes);

    // Hide boxes and labels for empty categories
    nodeGroups.attr('display', function (d) { return d.count > 0 ? null : 'none'; });

    nodeGroups.select('.node-box')
        .transition()
        .duration(duration)
        .attr('y', function (d) { return d.y0; })
        .attr('height', function (d) { return Math.max(0, d.y1 - d.y0); });

    var lastAxis = AXES.length - 1;

    // Label text. First axis: labels to the left. Every other axis: to the right.
    // (select, not selectAll, so each text gets its box's updated data)
    function labelAnchor(d) { return d.axis === 0 ? 'end' : 'start'; }

    nodeGroups.select('.name')
        .attr('text-anchor', labelAnchor)
        .text(function (d) { return d.label; });

    nodeGroups.select('.count')
        .attr('text-anchor', labelAnchor)
        .text(countText);

    // Middle axes sit on top of ribbons, so only their labels get the white box
    nodeGroups.select('.label-bg')
        .attr('display', function (d) {
            return d.axis > 0 && d.axis < lastAxis ? null : 'none';
        });

    // Move each label next to the middle of its box
    nodeGroups.select('.label')
        .transition()
        .duration(duration)
        .attr('transform', function (d) {
            var x = d.axis === 0 ? d.x - 8 : d.x + nodeWidth + 8;
            var y = (d.y0 + d.y1) / 2 - 6;
            return 'translate(' + x + ',' + y + ')';
        });
}


// ---------- Legend ----------
var legendItems = d3.select('#legend')
    .selectAll('.legend-item')
    .data(usageNames)
    .enter()
    .append('div')
    .attr('class', 'legend-item');

legendItems.append('div')
    .attr('class', 'legend-swatch')
    .style('background', function (d, i) { return usageColors[i]; });

legendItems.append('span')
    .text(function (d) { return d; });


// ---------- Load data and draw ----------
d3.csv('Social_media_impact_on_life.csv', dataPreprocessor).then(function (data) {
    allStudents = data;
    // Draw using the dropdowns' starting values (everyone, sleep quality)
    onFilterChanged();
});
