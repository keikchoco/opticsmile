<?php
require_once "../app/models/Treatment.php";
$rows = Treatment::forPatient($_SESSION['user']['id']);
?>

<h1 class="text-2xl font-bold mb-6">My Treatments</h1>

<div class="bg-white rounded shadow overflow-hidden">
<table class="w-full text-left">
<thead class="bg-blue-600 text-white">
<tr>
<th class="p-3">Date</th>
<th class="p-3">Service</th>
<th class="p-3">Diagnosis</th>
<th class="p-3">Procedure</th>
<th class="p-3">Notes</th>
</tr>
</thead>

<tbody>
<?php foreach($rows as $r): ?>
<tr class="border-b">
<td class="p-3"><?= date("M d, Y", strtotime($r['appointment_date'])) ?></td>
<td class="p-3"><?= $r['service'] ?></td>
<td class="p-3"><?= $r['diagnosis'] ?></td>
<td class="p-3"><?= $r['procedure_name'] ?></td>
<td class="p-3"><?= $r['notes'] ?></td>
</tr>
<?php endforeach; ?>

<?php if(empty($rows)): ?>
<tr>
<td colspan="5" class="p-6 text-center text-gray-500">
No treatments recorded yet.
</td>
</tr>
<?php endif; ?>
</tbody>
</table>
</div>
